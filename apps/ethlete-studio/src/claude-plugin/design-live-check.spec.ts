import { spawnSync } from 'child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it } from 'vitest';

const madeDirs: string[] = [];

const tempDir = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));

  madeDirs.push(dir);

  return dir;
};

afterEach(() => {
  for (const dir of madeDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const pluginRoot = resolve(__dirname, '../../claude-plugin/ethlete-studio');
const hookPath = join(pluginRoot, 'hooks/design-live-check.py');

const FAKE_ET = `#!/usr/bin/env python3
import sys
text = open(sys.argv[-1], encoding="utf-8").read()
with open(sys.argv[-1] + ".argv", "w", encoding="utf-8") as f:
    f.write(" ".join(sys.argv[1:]))
if "#fff" in text:
    print("HARD-CODED-COLOUR " + sys.argv[-1] + ": #fff outside foundations - use a foundations token")
    sys.exit(1)
`;

const FAKE_DESIGN = `const { readFileSync } = require('fs');
const file = process.argv.at(-1);
if (readFileSync(file, 'utf8').includes('#fff')) {
  console.log('HARD-CODED-COLOUR ' + file + ': #fff outside foundations - use a foundations token');
  process.exit(1);
}
`;

const repo = (options: { mcp?: boolean; localConfig?: Record<string, unknown> } = {}) => {
  const root = tempDir('studio-design-live-check-');
  const et = join(root, 'fake-et.py');

  writeFileSync(et, FAKE_ET);
  chmodSync(et, 0o755);
  mkdirSync(join(root, '.ethlete/design/acme/elements/hero'), { recursive: true });

  if (options.mcp !== false)
    writeFileSync(
      join(root, '.mcp.json'),
      JSON.stringify({ mcpServers: { 'ethlete-design': { command: 'python3', args: [et, 'design', 'mcp'] } } }),
    );

  writeFileSync(join(root, 'fake-design.cjs'), FAKE_DESIGN);

  if (options.localConfig)
    writeFileSync(join(root, 'ethlete-agents.config.local.json'), JSON.stringify(options.localConfig));

  return root;
};

const runHook = (options: { root: string; file: string; content: string; toolName?: string; design?: string }) => {
  const { root, file, content, toolName = 'Edit', design = join(root, 'missing-design.cjs') } = options;

  writeFileSync(join(root, file), content);

  const run = spawnSync('python3', [hookPath, '--agent', 'claude'], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, ETHLETE_STUDIO_DESIGN: design },
    input: JSON.stringify({
      cwd: root,
      hook_event_name: 'PostToolUse',
      tool_name: toolName,
      tool_input: { file_path: join(root, file) },
    }),
  });

  return { code: run.status, stderr: run.stderr, stdout: run.stdout };
};

const CSS = '.ethlete/design/acme/elements/hero/hero.css';

describe('design-live-check', () => {
  it('hands each finding of a written design file back to the agent', () => {
    const root = repo();
    const result = runHook({ root, file: CSS, content: '.x { color: #fff; }' });

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`The design check finds this in ${CSS}. Fix each finding now`);
    expect(result.stderr).toContain('HARD-CODED-COLOUR');
  });

  it('stays silent on a clean file', () => {
    expect(runHook({ root: repo(), file: CSS, content: '.x { color: var(--c); }' })).toEqual({
      code: 0,
      stderr: '',
      stdout: '',
    });
  });

  it('runs the design server command with lint in place of mcp', () => {
    const root = repo();

    runHook({ root, file: CSS, content: '.x {}', toolName: 'Write' });

    expect(readFileSync(join(root, `${CSS}.argv`), 'utf8')).toBe(`design lint ${join(root, CSS)}`);
  });

  it("runs Studio's design tool through the plugin launcher without a design server of the repo", () => {
    const root = repo({ mcp: false });

    expect(runHook({ root, file: CSS, content: '#fff', design: join(root, 'fake-design.cjs') }).code).toBe(2);
    expect(runHook({ root: repo({ mcp: false }), file: CSS, content: '#fff' }).code).toBe(0);
  });

  it('leaves files outside the design folder, other tools and a disabled hook alone', () => {
    const root = repo();

    expect(runHook({ root, file: 'hero.css', content: '#fff' }).code).toBe(0);
    expect(runHook({ root, file: CSS, content: '#fff', toolName: 'Read' }).code).toBe(0);
    expect(
      runHook({ root: repo({ localConfig: { disableHooks: ['design-live-check'] } }), file: CSS, content: '#fff' })
        .code,
    ).toBe(0);
  });
});

describe('design-live-check in the plugin', () => {
  it('is the PostToolUse write hook of the plugin and hands findings back', () => {
    const hooks = JSON.parse(readFileSync(join(pluginRoot, 'hooks/hooks.json'), 'utf8')) as {
      hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
    };
    const [command] = (hooks.hooks['PostToolUse'] ?? [])
      .filter((group) => new RegExp(`^(${group.matcher ?? '.*'})$`).test('Write'))
      .flatMap((group) => group.hooks.map((hook) => hook.command));
    const root = repo();

    expect(command).toContain('design-live-check.py');

    writeFileSync(join(root, CSS), '.x { color: #fff; }');
    const run = spawnSync('bash', ['-c', command ?? 'false'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_ROOT: pluginRoot },
      input: JSON.stringify({
        cwd: root,
        hook_event_name: 'PostToolUse',
        tool_name: 'Write',
        tool_input: { file_path: join(root, CSS) },
      }),
    });

    expect(run.status).toBe(2);
    expect(run.stderr).toContain('HARD-CODED-COLOUR');
  });
});
