import { describe, expect, it, vi } from 'vitest';

import type { AgentRun, CodexRun } from '../../content/mods/plugins/codex-runs/types';

vi.mock('claude-code', () => ({
  atom: ({ key }: { key: string }) => key,
  read: (engine: { state: Map<string, unknown> }, key: string) => Promise.resolve(engine.state.get(key)),
  update: async (engine: { state: Map<string, unknown> }, key: string, change: (previous: unknown) => unknown) => {
    engine.state.set(key, change(engine.state.get(key)));
  },
}));

type PaneNode = { type: string; props: { children?: PaneChild } };
type PaneChild = PaneNode | string | PaneChild[] | null | false | undefined;
type PaneEvent = { key?: string; ctrl?: boolean; shift?: boolean; meta?: boolean };
type PaneHandler = (engine: ReturnType<typeof createEngine>, event: PaneEvent, next: () => void) => Promise<PaneChild>;

const registerPath = '../../content/mods/plugins/codex-runs/hooks/register.tsx';
type PaneMatcher = { requestId?: string };
type Register = (on: (name: string, matcher: PaneMatcher | PaneHandler, handler?: PaneHandler) => void) => void;

const now = Date.parse('2026-12-03T08:50:00Z');
const latest = '2026-12-03T08-49-00-latest';
const older = '2026-12-03T08-48-00-older';

const agentRun = (id: string, text: string): AgentRun => ({
  id,
  log: `/tmp/codex-agent/${id}.jsonl`,
  session: 'own-session',
  cwd: '/workspace',
  label: 'codex',
  prompt: '',
  startedAt: now - 60_000,
  endedAt: null,
  state: 'running',
  error: '',
  progress: 'Checking files',
  trace: [{ kind: 'message', text }],
});

const tmuxRun = (id: string, owner: string): CodexRun => ({
  id,
  name: id,
  cwd: '/workspace',
  owner,
  startedAt: now - 60_000,
  endedAt: null,
  state: 'running',
  tail: ['Captured tmux output.'],
});

function createEngine() {
  const state = new Map<string, unknown>([
    [
      'agentRuns',
      [agentRun(latest, 'First run finished its check.'), agentRun(older, 'Second run generated a report.')],
    ],
    ['runs', [tmuxRun('codex-terminal', 'own-session'), tmuxRun('codex-hidden', 'other-session')]],
    ['selected', null],
  ]);
  return {
    state,
    session: { id: async () => 'own-session' },
    clock: { now: async () => now },
    ui: { resolve: () => ({ Box: 'Box', Text: 'Text' }), invalidate: vi.fn() },
  };
}

function paneText(node: PaneChild): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(paneText).join('');
  const content = paneText(node.props.children);
  return node.type === 'Text' ? content + '\n' : content;
}

describe('Codex runs pane', () => {
  it('moves through the visible runs with Up and Down and renders their output', async () => {
    const engine = createEngine();
    const handlers = new Map<string, PaneHandler>();
    const { register } = (await import(registerPath)) as { register: Register };
    register((name, matcher, handler) => {
      if (typeof matcher !== 'function' && matcher.requestId === 'codex-runs' && handler) {
        handlers.set(name, handler);
      }
    });
    const next = vi.fn();
    const render = async () => paneText(await handlers.get('ui.render')!(engine, {}, next));
    const press = async (key: string) => handlers.get('ui.key')?.(engine, { key }, next);

    expect(await render()).toContain('First run finished its check.');
    await press('down');
    const afterDown = await render();
    expect(afterDown).toContain('Second run generated a report.');
    expect(afterDown).not.toContain('First run finished its check.');
    expect(next).not.toHaveBeenCalled();

    await press('down');
    expect(await render()).toContain('Captured tmux output.');
    await press('down');
    expect(await render()).toContain('Captured tmux output.');
    expect(await render()).not.toContain('codex-hidden');

    await press('up');
    expect(await render()).toContain('Second run generated a report.');
    await press('up');
    await press('up');
    expect(await render()).toContain('First run finished its check.');
    await press('tab');
    expect(next).toHaveBeenCalledOnce();
  });
});
