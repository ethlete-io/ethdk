import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { briefPathsIn, pagesMentionedBy, parseConfig } from '../../content/mods/plugins/topic-pages/hooks/pages';

type Event = Record<string, unknown>;
type Hook = (engine: ReturnType<typeof createEngine>, event: Event, next: (event: Event) => Event) => Promise<Event>;
type Register = (on: (name: string, hook: Hook) => void) => void;

const registerPath = '../../content/mods/plugins/topic-pages/hooks/register.tsx';

const config = JSON.stringify({
  briefFolders: ['.claude/handoffs'],
  pages: [{ page: 'docs/shop-rules.md', skills: ['shop-lead'], mentions: ['apps/shop'] }],
});

const files = () =>
  new Map([
    ['/repo/.claude/topic-pages.json', config],
    ['/repo/docs/shop-rules.md', '1. Prices are integers.\n'],
    ['/repo/.claude/handoffs/cart-brief.md', 'Fix the cart in apps/shop.'],
    ['/repo/docs/overview.md', 'apps/shop sells things.'],
  ]);

const createEngine = (fs = files()) => ({
  logs: [] as string[],
  plugin: { name: 'topic-pages' },
  fs: {
    exists: (path: string) => Promise.resolve(fs.has(path)),
    read: (path: string) => (fs.has(path) ? Promise.resolve(fs.get(path) as string) : Promise.reject(new Error(path))),
  },
  session: { root: () => Promise.resolve('/repo') },
  ui: { log: (line: string) => Promise.resolve(void line) },
});

const load = async (fs?: Map<string, string>) => {
  vi.resetModules();
  const { register } = (await import(registerPath)) as { register: Register };
  const hooks = new Map<string, Hook>();
  register((name, hook) => hooks.set(name, hook));
  const current = createEngine(fs);
  current.ui.log = (line: string) => Promise.resolve(void current.logs.push(line));
  const run = (name: string, event: Event) => (hooks.get(name) as Hook)(current, event, (passed) => passed);
  return { run, engine: current };
};

const spawn = (prompt: string, extra: Event = {}) => ({ prompt, fork: false, ...extra });

describe('topic pages config', () => {
  it('finds the brief files of the brief folders only', () => {
    const prompt = 'Read /repo/.claude/handoffs/a-brief.md and docs/overview.md, then .claude/handoffs/b.md.';
    expect(briefPathsIn(prompt, ['.claude/handoffs'])).toEqual([
      '/repo/.claude/handoffs/a-brief.md',
      '.claude/handoffs/b.md',
    ]);
  });

  it('matches a page by what a text mentions', () => {
    expect(pagesMentionedBy(['work in apps/shop'], parseConfig(config))).toHaveLength(1);
    expect(pagesMentionedBy(['work in libs/core'], parseConfig(config))).toEqual([]);
  });
});

describe('topic pages mod', () => {
  it('appends the page to a subagent prompt that mentions the topic', async () => {
    const { run } = await load();
    const result = await run('agent.spawn', spawn('Fix apps/shop.'));
    expect(result['prompt']).toContain('1. Prices are integers.');
  });

  it('appends the page when the named brief file mentions the topic', async () => {
    const { run } = await load();
    const result = await run('agent.spawn', spawn('Your brief: .claude/handoffs/cart-brief.md'));
    expect(result['prompt']).toContain('1. Prices are integers.');
  });

  it('leaves unrelated, fork and resume spawns alone', async () => {
    const { run } = await load();
    for (const event of [
      spawn('Fix libs/core, see docs/overview.md'),
      spawn('Fix apps/shop', { fork: true }),
      spawn('Fix apps/shop', { resume: { agentId: 'a1' } }),
    ]) {
      expect(await run('agent.spawn', event)).toEqual(event);
    }
  });

  it('prints one line and goes on when the page is missing', async () => {
    const fs = files();
    fs.delete('/repo/docs/shop-rules.md');
    const { run, engine: current } = await load(fs);
    const event = spawn('Fix apps/shop.');
    expect(await run('agent.spawn', event)).toEqual(event);
    expect(current.logs).toHaveLength(1);
  });

  it('prints one line and goes on when the config is broken', async () => {
    const fs = files();
    fs.set('/repo/.claude/topic-pages.json', '{');
    const { run, engine: current } = await load(fs);
    const event = spawn('Fix apps/shop.');
    expect(await run('agent.spawn', event)).toEqual(event);
    expect(current.logs).toHaveLength(1);
  });
});

const sessionScript = resolve(__dirname, '../../content/mods/plugins/topic-pages/hooks/session.py');

describe('topic pages session hook', () => {
  const run = (data: Event, pageExists = true) => {
    const root = mkdtempSync(join(tmpdir(), 'topic-pages-'));
    mkdirSync(join(root, '.claude'));
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, '.claude/topic-pages.json'), config);
    if (pageExists) writeFileSync(join(root, 'docs/shop-rules.md'), '1. Prices are integers.\n');
    writeFileSync(
      join(root, 't.jsonl'),
      `${JSON.stringify({ type: 'user', message: { content: '<command-message>shop-lead</command-message>\n<command-name>/shop-lead</command-name>' } })}\n`,
    );
    const { stdout, status } = spawnSync('python3', [sessionScript], {
      input: JSON.stringify({ transcript_path: join(root, 't.jsonl'), ...data }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
      encoding: 'utf8',
    });
    rmSync(root, { recursive: true, force: true });
    expect(status).toBe(0);
    return stdout ? (JSON.parse(stdout) as { hookSpecificOutput?: Event; systemMessage?: string }) : undefined;
  };
  const contextOf = (data: Event) => run(data)?.hookSpecificOutput?.['additionalContext'];

  it('gives the page when the skill is loaded or typed', () => {
    expect(contextOf({ hook_event_name: 'PostToolUse', tool_input: { skill: 'shop-lead' } })).toContain('integers');
    expect(contextOf({ hook_event_name: 'UserPromptSubmit', prompt: '/shop-lead go' })).toContain('integers');
  });

  it('gives it again after resume and compaction, and one line after clear', () => {
    expect(contextOf({ hook_event_name: 'SessionStart', source: 'resume' })).toContain('integers');
    expect(contextOf({ hook_event_name: 'SessionStart', source: 'compact' })).toContain('integers');
    expect(contextOf({ hook_event_name: 'SessionStart', source: 'clear' })).toBe(
      'Before work under the shop-lead skill, read docs/shop-rules.md.',
    );
  });

  it('stays silent for another skill or prompt', () => {
    expect(run({ hook_event_name: 'PostToolUse', tool_input: { skill: 'commit' } })).toBeUndefined();
    expect(run({ hook_event_name: 'UserPromptSubmit', prompt: 'hello' })).toBeUndefined();
  });

  it('prints one line when the page is missing', () => {
    const output = run({ hook_event_name: 'UserPromptSubmit', prompt: '/shop-lead' }, false);
    expect(output?.systemMessage).toContain('cannot read docs/shop-rules.md');
  });
});
