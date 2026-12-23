import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { agentLaunchOf, cliMissingOf, notLoggedInOf } from './agent-settings.mjs';
import { codexAgentOf } from './codex-json.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import { PROMPT_BLOCKS } from './prompt-block-registry.mjs';
import { SDK_PAGE_PROMPT, SDK_PROMPT } from './sdk-rules.mjs';
import { chatParserOf, lineSplitterOf } from './stream-json.mjs';

const PROMPT_PATH = fileURLToPath(new URL('./agent-prompt.md', import.meta.url));

const UNKNOWN_SESSION = /no conversation found/i;

const PAGE_SECTIONS = ['### Page files', '### SDK parts'];

const sectionOf = (text, title) => {
  const start = text.indexOf(`${title}\n`);
  if (start < 0) throw new Error(`agent-prompt.md has no section "${title}"`);
  const next = text.slice(start + title.length).search(/^#{1,3} /mu);

  return next < 0 ? text.slice(start) : text.slice(start, start + title.length + next);
};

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

/** The agent's system prompt: `agent-prompt.md` with every block marker filled, plus the SDK rules when `sdkBase`. */
export const instructionsOf = (sdkBase) =>
  filledOf(readFileSync(PROMPT_PATH, 'utf8'), sdkBase) + (sdkBase ? SDK_PROMPT : '');

/** The system prompt of a session that only draws a page: the sections of `agent-prompt.md` on page files and SDK parts. */
export const pageInstructionsOf = (sdkBase) => {
  const text = readFileSync(PROMPT_PATH, 'utf8');

  return (
    filledOf(PAGE_SECTIONS.map((title) => sectionOf(text, title)).join('\n'), sdkBase) +
    (sdkBase ? SDK_PAGE_PROMPT : '')
  );
};

/** Starts the chat agent of the chosen CLI; both runners emit the same chat events. */
export function agentOf({
  settings,
  sessionId,
  resume,
  sdkBase = false,
  instructions = instructionsOf(sdkBase),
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
  onChunk,
  sessionId,
  resume,
  settings,
  instructions,
  tools = 'Read,Glob,Grep,Write,Edit',
  addDirs = [],
}) {
  const launch = agentLaunchOf(settings);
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
  });
  const split = lineSplitterOf();
  const parse = chatParserOf({ notLoggedIn: notLoggedInOf(settings) });
  const log = process.env.STUDIO_V3_AGENT_LOG;
  let stderr = '';
  let stopped = false;
  let output = false;

  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    if (stopped) return;
    output = true;
    if (log) void appendFile(log, chunk);
    onChunk?.(chunk);
    for (const line of split(chunk)) for (const event of parse(line)) onEvent(event);
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  child.stdin.on('error', () => undefined);
  child.once('error', (error) => {
    stopped = true;
    onEvent({ type: 'exit', error: error.code === 'ENOENT' ? cliMissingOf(settings) : error.message });
  });
  child.once('exit', (code, signal) => {
    if (stopped) return;
    stopped = true;
    const detail = stderr.trim().split('\n').at(-1) ?? '';
    const error = `Der Agent wurde beendet (${signal ?? `Code ${code}`}). ${detail}`.trim();
    onEvent(
      resume && !output && UNKNOWN_SESSION.test(stderr)
        ? { type: 'exit', error, resumeFailed: true }
        : { type: 'exit', error },
    );
  });

  return {
    send: (text) =>
      child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`),
    stop: () => {
      stopped = true;
      child.kill('SIGTERM');
    },
  };
}
