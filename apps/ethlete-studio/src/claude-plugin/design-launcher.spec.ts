import { spawnSync } from 'child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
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

const pluginSource = resolve(__dirname, '../../claude-plugin/ethlete-studio');

const FAKE_DESIGN = `const { writeFileSync } = require('fs');
writeFileSync(process.env.LAUNCH_OUT, JSON.stringify({ entry: __filename, argv: process.argv.slice(2), cwd: process.cwd() }));
process.exit(Number(process.env.LAUNCH_EXIT ?? 0));
`;

const writeFake = (path: string) => {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, FAKE_DESIGN);

  return path;
};

const installedPlugin = (options: { bundled: boolean }) => {
  const root = tempDir('studio-design-launcher-');
  const resources = join(root, 'repo', 'apps', 'resources');
  const plugin = join(resources, 'claude-plugin', 'ethlete-studio');

  cpSync(pluginSource, plugin, { recursive: true });

  const bundled = options.bundled ? writeFake(join(resources, 'cli-runtime', 'src', 'bin.js')) : undefined;

  return { root, plugin, bundled };
};

const launch = (options: { plugin: string; root: string; env?: Record<string, string>; exit?: number }) => {
  const { plugin, root, env = {}, exit = 0 } = options;
  const project = mkdtempSync(join(root, 'project-'));
  const out = join(root, 'launch.json');
  const run = spawnSync(process.execPath, [join(plugin, 'scripts', 'design.mjs'), 'design', 'mcp'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: process.env['PATH'] ?? '',
      HOME: root,
      XDG_DATA_HOME: join(root, 'data'),
      CLAUDE_PROJECT_DIR: project,
      LAUNCH_OUT: out,
      LAUNCH_EXIT: String(exit),
      ...env,
    },
  });
  const seen = run.status === 127 ? null : (JSON.parse(readFileSync(out, 'utf8')) as Record<string, unknown>);

  return { code: run.status, stderr: run.stderr, seen, project };
};

describe('the plugin design launcher', () => {
  it('runs the design tool Studio bundles next to the plugin, in the project, with the exit code', () => {
    const { root, plugin, bundled } = installedPlugin({ bundled: true });
    const { code, seen, project } = launch({ plugin, root, exit: 3 });

    expect(code).toBe(3);
    expect(seen).toEqual({ entry: bundled, argv: ['design', 'mcp'], cwd: project });
  });

  it('follows the runtime record a started Studio leaves when the plugin is not next to it', () => {
    const { root, plugin } = installedPlugin({ bundled: false });
    const recorded = writeFake(join(root, 'studio', 'cli-runtime', 'src', 'bin.js'));

    mkdirSync(join(root, 'data', 'io.ethlete.studio'), { recursive: true });
    writeFileSync(join(root, 'data', 'io.ethlete.studio', 'design-runtime.json'), JSON.stringify({ entry: recorded }));

    expect(launch({ plugin, root }).seen?.['entry']).toBe(recorded);
  });

  it('runs the dist/libs/studio build of the SDK checkout the plugin lives in', () => {
    const root = tempDir('studio-design-launcher-');
    const repo = join(root, 'sdk');
    const plugin = join(repo, 'apps', 'ethlete-studio', 'claude-plugin', 'ethlete-studio');

    cpSync(pluginSource, plugin, { recursive: true });
    const built = writeFake(join(repo, 'dist', 'libs', 'studio', 'src', 'bin.js'));

    expect(launch({ plugin, root }).seen?.['entry']).toBe(built);
  });

  it('prefers the entry ETHLETE_STUDIO_DESIGN names', () => {
    const { root, plugin } = installedPlugin({ bundled: true });
    const named = writeFake(join(root, 'named', 'bin.js'));

    expect(launch({ plugin, root, env: { ETHLETE_STUDIO_DESIGN: named } }).seen?.['entry']).toBe(named);
  });

  it('names every place it looked when Studio is nowhere', () => {
    const { root, plugin } = installedPlugin({ bundled: false });
    const { code, stderr } = launch({ plugin, root });

    expect(code).toBe(127);
    expect(stderr).toContain('Ethlete Studio design tool not found');
    expect(stderr).toContain(join('resources', 'cli-runtime', 'src', 'bin.js'));
    expect(stderr).toContain('ETHLETE_STUDIO_DESIGN');
  });
});
