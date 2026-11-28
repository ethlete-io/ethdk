#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RUNTIME_ENTRY = join('cli-runtime', 'src', 'bin.js');
const STUDIO_IDENTIFIER = 'io.ethlete.studio';

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

const recordedEntry = () => {
  const { platform, env } = process;
  const data =
    platform === 'win32'
      ? env['APPDATA']
      : platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support')
        : env['XDG_DATA_HOME'] && isAbsolute(env['XDG_DATA_HOME'])
          ? env['XDG_DATA_HOME']
          : join(homedir(), '.local', 'share');

  if (!data) return undefined;

  try {
    const record = JSON.parse(readFileSync(join(data, STUDIO_IDENTIFIER, 'design-runtime.json'), 'utf8'));

    return typeof record?.entry === 'string' && isAbsolute(record.entry) ? record.entry : undefined;
  } catch {
    return undefined;
  }
};

const candidates = () => {
  const named = process.env['ETHLETE_STUDIO_DESIGN'];

  if (named) return [named];

  const repo = resolve(PLUGIN_ROOT, '..', '..', '..', '..');

  return [
    resolve(PLUGIN_ROOT, '..', '..', RUNTIME_ENTRY),
    join(repo, 'dist', 'apps', 'ethlete-studio', RUNTIME_ENTRY),
    join(repo, 'dist', 'libs', 'studio', 'src', 'bin.js'),
    recordedEntry(),
  ].filter(Boolean);
};

const tried = candidates();
const entry = tried.find(isFile);

if (!entry) {
  process.stderr.write(
    [
      'Ethlete Studio design tool not found. Tried:',
      ...tried.map((path) => `  ${path}`),
      'Start Ethlete Studio once so it records its design tool, or set ETHLETE_STUDIO_DESIGN to its cli-runtime/src/bin.js.',
      '',
    ].join('\n'),
  );
  process.exit(127);
}

const project = process.env['CLAUDE_PROJECT_DIR'];
const child = spawn(process.execPath, [entry, ...process.argv.slice(2)], {
  cwd: project && existsSync(project) ? project : process.cwd(),
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));

child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
