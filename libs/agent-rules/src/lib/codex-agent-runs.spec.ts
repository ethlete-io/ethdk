import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  agentRunOf,
  claimRuns,
  commandOf,
  emptyTrace,
  feedTrace,
  finishNotices,
  isCodexAgentCommand,
  isRunNamed,
  parseRunIndex,
  parseTrace,
  shortIdOf,
  stampTime,
  statusOf,
} from '../../content/mods/plugins/codex-runs/hooks/agent-runs';
import type { AgentRun, RunIndex } from '../../content/mods/plugins/codex-runs/hooks/agent-runs';

const text = readFileSync(resolve(__dirname, 'fixtures/codex-agent/read-only-run.jsonl'), 'utf8');
const lines = text.trimEnd().split('\n');
const id = '2026-11-29T00-12-42-892Z';
const started = stampTime(id);
const index: RunIndex = {
  pid: 4242,
  session: 'session-a',
  cwd: '/work/repo',
  model: 'gpt-6.2-sol',
  effort: 'low',
  sandbox: 'read-only',
  prompt: 'Which design commands are unused?',
  startedAt: started,
  log: `/tmp/codex-agent/${id}.jsonl`,
};

const runOf = (overrides: Partial<Parameters<typeof agentRunOf>[0]> = {}) =>
  agentRunOf({
    id,
    log: index.log,
    index,
    trace: parseTrace(text),
    logChangedAt: started + 60_000,
    isAlive: true,
    now: started + 120_000,
    ...overrides,
  });

describe('codex-agent trace parsing', () => {
  it('reads a finished read-only run', () => {
    const trace = parseTrace(text);

    expect(trace.thread).toBe('01a224a5-9d17-7bd0-8b08-9cfb8179ffa2');
    expect(trace.commands).toBe(5);
    expect(trace.isCompleted).toBe(true);
    expect(trace.isFailed).toBe(false);
    expect(trace.outputTokens).toBe(12647);
    expect(trace.files).toEqual([]);
    expect(trace.lines.filter((line) => line.kind === 'message')).toHaveLength(3);
    expect(trace.lastCommand).toMatch(/^rg -n 'SKETCH-BASE-STALE/);
  });

  it('shows the command while it still runs, before its completion line', () => {
    const live = parseTrace(lines.slice(0, 4).join('\n'));

    expect(live.isCompleted).toBe(false);
    expect(live.commands).toBe(0);
    expect(live.lastCommand).toMatch(/^rg --files libs\/studio/);
  });

  it('keeps a line cut at a chunk end until the rest arrives', () => {
    const cut = text.indexOf('"turn.started"') + 5;
    const first = feedTrace({ trace: emptyTrace(), rest: '' }, text.slice(0, cut));
    const second = feedTrace(first, text.slice(cut));

    expect(first.trace.thread).toBe('01a224a5-9d17-7bd0-8b08-9cfb8179ffa2');
    expect(second.trace).toEqual(parseTrace(text));
  });

  it('strips the shell wrapper codex puts around each command', () => {
    expect(commandOf(`/usr/bin/zsh -lc "rg -n 'a|b' plans/"`)).toBe(`rg -n 'a|b' plans/`);
    expect(commandOf(`/bin/bash -lc 'git status --short'`)).toBe('git status --short');
    expect(commandOf('ls')).toBe('ls');
  });

  it('collects changed files and a failed turn', () => {
    const trace = parseTrace(
      [
        lines[0],
        JSON.stringify({
          type: 'item.completed',
          item: { id: 'item_9', type: 'file_change', changes: [{ kind: 'update', path: 'a.ts' }] },
        }),
        JSON.stringify({ type: 'turn.failed', error: { message: 'stream disconnected' } }),
      ].join('\n'),
    );

    expect(trace.files).toEqual(['a.ts']);
    expect(trace.isFailed).toBe(true);
    expect(trace.errors).toEqual(['stream disconnected']);
  });
});

describe('codex-agent runs', () => {
  it('reads the stamp of a log file name', () => {
    expect(new Date(started).toISOString()).toBe('2026-11-29T00:12:42.892Z');
  });

  it('parses the run index and refuses one without a start', () => {
    expect(parseRunIndex(JSON.stringify(index))).toMatchObject({ pid: 4242, session: 'session-a' });
    expect(parseRunIndex('{"pid":1}')).toBeNull();
    expect(parseRunIndex('not json')).toBeNull();
  });

  it('is running until the index has an end, and done or failed after', () => {
    expect(runOf().state).toBe('running');
    expect(runOf({ index: { ...index, endedAt: started + 90_000, exitCode: 0 } })).toMatchObject({
      state: 'done',
      endedAt: started + 90_000,
    });
    expect(runOf({ index: { ...index, endedAt: started + 90_000, failed: true, error: 'boom' } })).toMatchObject({
      state: 'failed',
      error: 'boom',
    });
  });

  it('fails a run whose wrapper died without an end mark', () => {
    expect(runOf({ isAlive: false })).toMatchObject({ state: 'failed', error: expect.stringContaining('end mark') });
    expect(runOf({ isAlive: null }).state).toBe('running');
  });

  it('reads a run of a wrapper without an index from its trace alone', () => {
    expect(runOf({ index: null }).state).toBe('done');
    expect(runOf({ index: null, trace: parseTrace(lines.slice(0, 4).join('\n')) }).state).toBe('running');
    expect(
      runOf({ index: null, trace: parseTrace(lines.slice(0, 4).join('\n')), now: started + 60 * 60_000 }).state,
    ).toBe('failed');
  });

  it('builds the progress line from the latest trace line', () => {
    expect(runOf().progress).toMatch(/^5 cmd · “\| Feature \| Entry point/);
    expect(runOf({ trace: parseTrace(lines.slice(0, 5).join('\n')) }).progress).toMatch(/^1 cmd · \$ rg --files/);
  });

  it('writes the status line from the running runs', () => {
    const running = runOf();
    const done = runOf({ index: { ...index, endedAt: started + 1000 } });

    expect(statusOf([running, done], 'session-a', started + 3 * 60_000 + 5000)).toBe('Codex: 1 running, 3m');
    expect(statusOf([done], 'session-a', started)).toBeUndefined();
  });

  it('counts only the running runs the own session started in the status line', () => {
    const own = runOf();
    const other: AgentRun = { ...own, id: 'other', session: 'session-b' };

    expect(statusOf([own, other], 'session-a', started + 60_000)).toBe('Codex: 1 running, 1m');
    expect(statusOf([other], 'session-a', started + 60_000)).toBeUndefined();
  });

  it('toasts a run of the own session once it leaves running', () => {
    const running = runOf();
    const done = runOf({ index: { ...index, endedAt: started + 65_000 } });
    const other: AgentRun = { ...done, id: 'other', session: 'session-b' };

    expect(finishNotices([running], [done], 'session-a', started)).toEqual([
      'Codex run done in 1m05s: Which design commands are unused?',
    ]);
    expect(finishNotices([], [done], 'session-a', started)).toEqual([]);
    expect(finishNotices([{ ...running, id: 'other' }], [other], 'session-a', started)).toEqual([]);
  });

  it('pairs each codex-agent tool call with the run it started', () => {
    const run = runOf();
    const later: AgentRun = { ...run, id: 'later', startedAt: started + 20_000 };
    const waiting = [
      { toolUseId: 'tool-1', at: started - 1000 },
      { toolUseId: 'tool-2', at: started + 19_000 },
    ];

    expect(claimRuns(waiting, {}, [later, run], 'session-a')).toEqual({
      claimed: { 'tool-1': id, 'tool-2': 'later' },
      waiting: [],
    });
    expect(claimRuns(waiting.slice(0, 1), {}, [run], 'session-b').waiting).toHaveLength(1);
  });

  it('names a run by its local start time', () => {
    const local = new Date(stampTime(id)).toLocaleTimeString('en-GB', { hour12: false });
    expect(shortIdOf(id)).toBe(local);
    expect(isRunNamed({ id }, local)).toBe(true);
    expect(isRunNamed({ id }, local.replace(/:/g, '-'))).toBe(true);
    expect(isRunNamed({ id }, '99:99:99')).toBe(false);
  });

  it('recognises a codex-agent start but not its help', () => {
    expect(isCodexAgentCommand('node .agents/skills/ethlete-codex-subagent/codex-agent.mjs -e low "hi"')).toBe(true);
    expect(isCodexAgentCommand('node codex-agent.mjs --help')).toBe(false);
    expect(isCodexAgentCommand('node codex-limit.mjs')).toBe(false);
  });
});
