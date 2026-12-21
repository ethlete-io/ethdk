import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { agentLaunchOf, cliMissingOf, notLoggedInOf } from './agent-settings.mjs';
import { codexAgentOf } from './codex-json.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import { freePageCatalogOf } from './free-page-parts-prompt.mjs';
import { PROMPT_BLOCKS } from './prompt-block-registry.mjs';
import { SDK_PROMPT } from './sdk-rules.mjs';
import { chatParserOf, lineSplitterOf } from './stream-json.mjs';

const PROMPT_PATH = fileURLToPath(new URL('./agent-prompt.md', import.meta.url));

const UNKNOWN_SESSION = /no conversation found/i;

const SECTION_FORMAT = /### Section format\n[\s\S]*?(?=### Changes to the page)/u;

/** The agent's system prompt: `agent-prompt.md` with every block marker filled, plus the SDK rules when `sdkBase`. A `freePage` prompt swaps the section format rules for the short SDK part catalog. */
export const instructionsOf = (sdkBase, { freePage = false } = {}) => {
  const source = readFileSync(PROMPT_PATH, 'utf8');
  const text = freePage ? source.replace(SECTION_FORMAT, () => `${freePageCatalogOf()}\n\n`) : source;
  const blocks = Object.fromEntries(
    Object.entries(PROMPT_BLOCKS).filter(([name]) => text.includes(`<!-- block:${name} -->`)),
  );

  return filledPromptOf(text, blocks) + (sdkBase ? SDK_PROMPT : '');
};

/** Starts the chat agent of the chosen CLI; both runners emit the same chat events. */
export function agentOf({
  settings,
  sessionId,
  resume,
  sdkBase = false,
  freePage = false,
  onSession = () => undefined,
  ...rest
}) {
  if (settings.cli === 'codex') {
    return codexAgentOf({
      ...rest,
      settings,
      threadId: resume ? sessionId : null,
      instructions: instructionsOf(sdkBase, { freePage }),
      onThread: onSession,
    });
  }

  return claudeAgentOf({ ...rest, settings, sessionId, resume, sdkBase, freePage });
}

function claudeAgentOf({
  cwd,
  onEvent,
  onChunk,
  sessionId,
  resume,
  settings,
  sdkBase,
  freePage,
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
    instructionsOf(sdkBase, { freePage }),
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
