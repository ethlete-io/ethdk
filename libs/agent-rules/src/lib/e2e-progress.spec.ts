import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  parse,
  parseUnit,
  registryRuns,
  setupRuns,
  worktreeRoots,
} from '../../content/mods/plugins/e2e-progress/hooks/progress';

const fixture = (name: string) => readFileSync(resolve(__dirname, 'fixtures/e2e-progress', name), 'utf8');

vi.mock('claude-code', () => ({
  atom: ({ key }: { key: string }) => key,
  read: async (engine: { state: Map<string, unknown> }, key: string) => engine.state.get(key),
  update: async (engine: { state: Map<string, unknown> }, key: string, change: () => unknown) => {
    engine.state.set(key, change());
  },
}));

describe('e2e-progress parse', () => {
  it('counts the ok, x and dash markers of a list reporter without unicode symbols (w20 run)', () => {
    const p = parse('run.log', fixture('w20.log'), new Set(), 0, 0, null);

    expect(p.workers).toBe(20);
    expect(p.total).toBe(1719);
    expect(p.passed).toBe(8);
    expect(p.failed).toBe(1);
    expect(p.skipped).toBe(2);
    expect(p.failures).toHaveLength(1);
  });

  it('reads a finished vitest run from its summary', () => {
    const p = parseUnit('run.log', fixture('vitest-unit.log'), 0, 0, false);

    expect(p).toMatchObject({ kind: 'unit', total: 28, passed: 28, failed: 0, isDone: true, duration: '291ms' });
  });

  it('counts the tests of the finished files while vitest still runs', () => {
    const live = fixture('vitest-unit.log').split('\n').slice(0, 4).join('\n');

    expect(parseUnit('run.log', live, 0, 0, false)).toMatchObject({ passed: 1, failed: 0, total: 0, isDone: false });
  });

  it('reads a node --test run from its summary, and from its ticks while it runs', () => {
    const text = fixture('node-test-unit.log');
    const live = text.slice(0, text.indexOf('ℹ tests'));

    expect(parseUnit('run.log', text, 0, 0, false)).toMatchObject({ total: 5, passed: 5, failed: 0, isDone: true });
    expect(parseUnit('run.log', live, 0, 0, false)).toMatchObject({ passed: 5, isDone: false });
    expect(parseUnit('run.log', '', 0, 0, true)).toMatchObject({ passed: 0, isDone: true });
    expect(parseUnit('run.log', '✔  nx run core:build:production\n', 0, 0, false)).toMatchObject({ passed: 0 });
  });
});

describe('e2e-progress registry', () => {
  it('lists live and recently finished runs of the session and its project', async () => {
    const registry = '/tmp/ethlete-runs';
    const now = 100_000;
    const sdk = '/home/tom/dev/ethlete-sdk';
    const fifagg = '/home/tom/dev/fut-frontend';
    const entries = [
      { cwd: sdk + '/libs/agent-rules', pid: 1001 },
      { cwd: sdk, pid: 1007, sessionId: 'other-session' },
      { cwd: sdk, pid: 1008, sessionId: undefined },
      { cwd: fifagg, pid: 1002 },
      { cwd: sdk + '-other', pid: 1003 },
      { cwd: sdk, pid: 1004, endedAt: now - 1000 },
      { cwd: sdk, pid: 1009, endedAt: now - 1000, exitCode: 130 },
      { cwd: sdk, pid: 1010 },
      { cwd: fifagg, pid: 1005, endedAt: now - 1000 },
      { pid: 1006 },
    ].map((entry) => ({
      sessionId: 'mine',
      ...entry,
      log: `${registry}/${entry.pid}.log`,
      machine: 'tank',
      label: 'playwright',
    }));
    const fs = {
      list: async () => entries.map(({ pid }) => ({ name: `${pid}.json`, kind: 'file' })),
      read: async (path: string) => JSON.stringify(entries.find(({ pid }) => path === `${registry}/${pid}.json`)),
      stat: async (path: string) => {
        if (path === '/proc/1010') throw new Error('No such process');
        return { mtimeMs: now };
      },
    };
    const runPids = async (projectRoot: string) =>
      (await registryRuns(fs, { nowMs: now, projectRoot, sessionId: 'mine' })).map(({ entry }) => entry.pid);

    expect(await runPids(sdk)).toEqual([1001, 1004]);
    expect(await runPids(fifagg)).toEqual([1002, 1005]);
  });
});

describe('e2e-progress sibling worktrees', () => {
  const porcelain = [
    'worktree /home/tom/dev/fifagg/fifagg-frontend',
    'HEAD 1111111111111111111111111111111111111111',
    'branch refs/heads/next',
    '',
    'worktree /home/tom/dev/fifagg/fifagg-frontend-sdk113',
    'HEAD 2222222222222222222222222222222222222222',
    'branch refs/heads/sdk113',
    '',
  ].join('\n');
  const gate = '/home/tom/dev/fifagg/fifagg-frontend-sdk113/.claude/handoffs/sdk113/gate.log';
  const now = 1_000_000;

  it('lists every worktree of the repository', () => {
    expect(worktreeRoots(porcelain)).toEqual([
      '/home/tom/dev/fifagg/fifagg-frontend',
      '/home/tom/dev/fifagg/fifagg-frontend-sdk113',
    ]);
  });

  it('shows a fresh empty log as setup while playwright runs in that worktree', () => {
    const shown = setupRuns(
      [{ path: gate, mtimeMs: now - 30_000 }],
      worktreeRoots(porcelain),
      ['/home/tom/dev/fifagg/fifagg-frontend-sdk113/apps/e2e'],
      now,
    );

    expect(shown).toMatchObject([{ path: gate, isSetup: true, isDone: false }]);
  });

  it('shows nothing without a playwright process in that worktree, or for a stale log', () => {
    const roots = worktreeRoots(porcelain);

    expect(
      setupRuns([{ path: gate, mtimeMs: now - 30_000 }], roots, ['/home/tom/dev/fifagg/fifagg-frontend'], now),
    ).toEqual([]);
    expect(
      setupRuns(
        [{ path: gate, mtimeMs: now - 3_600_000 }],
        roots,
        ['/home/tom/dev/fifagg/fifagg-frontend-sdk113'],
        now,
      ),
    ).toEqual([]);
  });
});

describe('e2e-progress band', () => {
  it('drops killed logs and keeps a quiet Playwright run in the same worktree', async () => {
    const root = '/workspace';
    const dir = `${root}/.claude/handoffs`;
    const logs = new Map([
      [`${dir}/killed.log`, { pid: 101, mtimeMs: 1_000_000 }],
      [`${dir}/interrupted.log`, { pid: 102, mtimeMs: 1_000_000 }],
      [`${dir}/slow.log`, { pid: 103, mtimeMs: 1_000_000 }],
    ]);
    const partial = fixture('w20.log');
    const livePids = new Set([101, 102, 103]);
    const state = new Map<string, unknown>([
      ['runs', []],
      ['path', null],
    ]);
    let nowMs = 1_000_000;
    let tick: () => Promise<void> = vi.fn();
    const engine = {
      state,
      session: { root: async () => root, cwd: async () => root, id: async () => 'mine' },
      clock: {
        now: async () => nowMs,
        every: (_ms: number, run: () => Promise<void>) => {
          tick = run;
          return { cancel: vi.fn() };
        },
      },
      command: { register: vi.fn() },
      ui: { status: vi.fn(), close: vi.fn() },
      process: {
        run: async ([bin]: string[]) => ({
          exitCode: 0,
          stdout:
            bin === 'git'
              ? `worktree ${root}\n`
              : [...livePids]
                  .map((pid) =>
                    pid === 103
                      ? `${pid} /usr/bin/tee ${dir}/slow.log`
                      : `${pid} node /node_modules/.bin/playwright test`,
                  )
                  .join('\n'),
        }),
      },
      fs: {
        list: async (path: string) => {
          if (path === '/proc/103/fd') return [{ name: '3', kind: 'file', mtimeMs: nowMs }];
          if (path !== dir) return [];
          return [...logs].map(([log, { mtimeMs }]) => ({ name: log.split('/').pop(), kind: 'file', mtimeMs }));
        },
        read: async (path: string) => {
          if (!logs.has(path)) throw new Error('Missing file');
          return path.endsWith('/interrupted.log') && nowMs > 1_000_000 ? `${partial}\nexit 143\n` : partial;
        },
        stat: async (path: string) => {
          if (path === root || path === '/proc/self/fd') return { kind: 'dir', realPath: path };
          const writer = [...logs].find(
            ([, { pid }]) => livePids.has(pid) && path === `/proc/${pid}/fd/${pid === 103 ? 3 : 1}`,
          );
          if (writer) return { kind: 'file', realPath: writer[0] };
          throw new Error('Missing path');
        },
      },
    };

    type Start = (mod: typeof engine, event: object, next: () => void) => Promise<void>;
    const registerPath = '../../content/mods/plugins/e2e-progress/hooks/register.tsx';
    const { register } = (await import(registerPath)) as {
      register: (on: (name: string, handler: Start | Record<string, string>) => void) => void;
    };
    let start: Start | undefined;
    register((name, handler) => {
      if (name === 'session.start' && typeof handler === 'function') start = handler;
    });
    await start!(engine, {}, vi.fn());
    await tick();
    expect(state.get('runs')).toMatchObject([...logs.keys()].sort().map((path) => ({ path })));

    nowMs += 5_000;
    livePids.delete(101);
    logs.get(`${dir}/interrupted.log`)!.mtimeMs = nowMs;
    await tick();
    expect(state.get('runs')).toMatchObject([{ path: `${dir}/slow.log`, isDone: false }]);
    expect(engine.ui.status).toHaveBeenLastCalledWith(expect.stringMatching(/^runs slow /));

    nowMs += 16 * 60_000;
    await tick();
    expect(state.get('runs')).toMatchObject([{ path: `${dir}/slow.log`, isDone: false }]);
  });
});
