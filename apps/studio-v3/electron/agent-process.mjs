import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { agentEndErrorOf, agentStartErrorOf } from './agent-end.mjs';
import { agentOutputOf } from './agent-output.mjs';
import { agentLaunchOf, notLoggedInOf } from './agent-settings.mjs';
import { codexAgentOf } from './codex-json.mjs';
import { endOf } from './process-end.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import { PROMPT_BLOCKS } from './prompt-block-registry.mjs';
import { lentSectionsOf, SECTIONS_OF_STEP, sectionsIn } from './prompt-sections.mjs';
import { SDK_DOCS_RULE } from './sdk-docs.mjs';
import { SDK_PAGE_PROMPT, SDK_PROMPT } from './sdk-rules.mjs';
import { chatParserOf, lineSplitterOf } from './stream-json.mjs';

const PROMPT_PATH = fileURLToPath(new URL('./agent-prompt.md', import.meta.url));

const WEB_TOOLS = ['WebSearch', 'WebFetch'];

const UNKNOWN_SESSION = /no conversation found/i;

const BY_BASE = /(?:<!-- sdk -->((?:(?!<!-- (?:studio|end) -->)[\s\S])*))?(?:<!-- studio -->([\s\S]*?))?<!-- end -->/gu;

/** `text` with the part between `<!-- sdk -->` and `<!-- studio -->` for a product on the SDK, and the one up to `<!-- end -->` for any other. */
const textOfBase = (text, sdkBase) => text.replace(BY_BASE, (_, sdk = '', studio = '') => (sdkBase ? sdk : studio));

const filledOf = (raw, sdkBase) => {
  const text = textOfBase(raw, sdkBase);
  const blocks = Object.fromEntries(
    Object.entries(PROMPT_BLOCKS).filter(([name]) => text.includes(`<!-- block:${name} -->`)),
  );

  return filledPromptOf(text, blocks);
};

/** The system prompt of a session on `step`: its sections of `agent-prompt.md` (`SECTIONS_OF_STEP`, all of them without a step) with every block marker filled, plus the SDK rules when `sdkBase`. */
export const instructionsOf = (sdkBase, step = null) => {
  const text = readFileSync(PROMPT_PATH, 'utf8');

  return (
    filledOf(step ? sectionsIn(text, SECTIONS_OF_STEP[step]) : text, sdkBase) +
    (sdkBase && step !== 'names' ? (step === 'page' ? SDK_PAGE_PROMPT : SDK_PROMPT) : '')
  );
};

/** The system prompt of a session that only draws a page. */
export const pageInstructionsOf = (sdkBase) => instructionsOf(sdkBase, 'page');

/** The sections of the step `asked` that a session on `step` lacks, to go along with the message; empty when it lacks none. */
export const lentInstructionsOf = (sdkBase, step, asked) =>
  filledOf(sectionsIn(readFileSync(PROMPT_PATH, 'utf8'), lentSectionsOf(step, asked)), sdkBase);

/** Starts the chat agent of the chosen CLI; both runners emit the same chat events. `stop()` ends it: no event follows, and its promise is the one of `endOf`. `onUnread` gets what the agent had sent by then and Studio had not read. Codex, which runs commands, gives both a second argument: a time each event was surely sent after. */
export function agentOf({
  settings,
  sessionId,
  resume,
  sdkBase = false,
  step = null,
  instructions = instructionsOf(sdkBase, step),
  onSession = () => undefined,
  ...rest
}) {
  if (settings.cli === 'codex') {
    return codexAgentOf({
      ...rest,
      settings,
      threadId: resume ? sessionId : null,
      instructions,
      onThread: onSession,
    });
  }

  return claudeAgentOf({ ...rest, settings, sessionId, resume, instructions });
}

function claudeAgentOf({
  cwd,
  onEvent,
  onUnread = () => undefined,
  onChunk,
  onWriting = null,
  onSaid = () => undefined,
  sessionId,
  resume,
  settings,
  instructions,
  tools = ['Read,Glob,Grep,Write,Edit', ...WEB_TOOLS].join(','),
  addDirs = [],
}) {
  const launch = agentLaunchOf(settings);
  const allowed = tools
    .split(',')
    .flatMap((tool) => (WEB_TOOLS.includes(tool) ? [tool] : tool === 'Read' ? [SDK_DOCS_RULE] : []));
  const args = [
    '-p',
    '--safe-mode',
    '--setting-sources',
    'user',
    '--settings',
    JSON.stringify({ env: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } }),
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--permission-mode',
    'acceptEdits',
    '--tools',
    tools,
    // `acceptEdits` covers no web tool and no read outside `cwd`: without it a headless run refuses each one.
    ...(allowed.length ? ['--allowedTools', allowed.join(',')] : []),
    '--strict-mcp-config',
    '--append-system-prompt',
    instructions,
    // Without it a resumed chat keeps the system prompt of its first request and ignores `instructions`.
    '--system-prompt-snapshot',
    'off',
    resume ? '--resume' : '--session-id',
    sessionId,
    ...addDirs.flatMap((dir) => ['--add-dir', dir]),
    ...launch.args,
  ];
  const child = spawn('claude', args, {
    cwd,
    env: launch.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: true,
  });
  const end = endOf(child);
  const reading = agentOutputOf(child.stdout);
  const split = lineSplitterOf();
  const parse = chatParserOf({
    notLoggedIn: notLoggedInOf(settings),
    onWriting: onWriting && ((part) => !stopped && onWriting(part)),
    onSaid: (said) => !stopped && onSaid(said),
  });
  const log = process.env.STUDIO_V3_AGENT_LOG;
  let stderr = '';
  let stopped = false;
  let isStopping = false;
  let output = false;

  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    if (stopped && !isStopping) return;
    output = true;
    if (log) void appendFile(log, chunk);
    onChunk?.(chunk);
    // Ordering: `parse` hands on the pieces of a file itself, so the events of the lines before must be out: a piece of a round Studio does not know yet is dropped.
    for (const line of split(chunk))
      for (const event of parse(line)) {
        if (isStopping) onUnread(event);
        else if (!stopped) onEvent(event);
      }
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  child.stdin.on('error', () => undefined);
  child.once('error', (error) => {
    if (stopped) return;
    stopped = true;
    onEvent({ type: 'exit', error: agentStartErrorOf(error, settings) });
  });
  child.once('exit', (code, signal) => {
    if (stopped) return;
    stopped = true;
    const error = agentEndErrorOf({ settings, code, signal, stderr });
    onEvent(
      resume && !output && UNKNOWN_SESSION.test(stderr)
        ? { type: 'exit', error, resumeFailed: true }
        : { type: 'exit', error, isBrokenOff: output || signal !== null },
    );
  });

  return {
    send: (text) =>
      child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`),
    stop: async () => {
      isStopping ||= !stopped;
      stopped = true;
      const isEnded = await end();
      await reading.drained();
      isStopping = false;

      return isEnded;
    },
  };
}
