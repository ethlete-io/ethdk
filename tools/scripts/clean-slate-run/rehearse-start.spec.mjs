import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { portOfLog, startStudio } from './rehearse-start.mjs';

const SDK = resolve(import.meta.dirname, '../../..');

const electron = join(SDK, 'node_modules/electron/dist/electron');
const noHeadlessStudio = () =>
  !existsSync(electron)
    ? 'the Electron binary is not installed'
    : spawnSync('sh', ['-c', 'command -v xvfb-run']).status !== 0
      ? 'xvfb-run is not installed'
      : spawnSync(electron, ['--version'], { timeout: 30_000 }).status !== 0
        ? 'the Electron binary does not start here'
        : false;

const projectIn = (root, name) => {
  const project = join(root, name);
  mkdirSync(join(project, '.ethlete/design'), { recursive: true });
  writeFileSync(join(project, '.ethlete/design/config.json'), '{"products":{}}\n');
  return project;
};

test('portOfLog reads the port Studio printed', () => {
  assert.equal(portOfLog('x\nStudio v2 listening on port 41873\ny\n'), 41873);
  assert.equal(portOfLog('Local: http://127.0.0.1:4510/'), undefined);
});

test(
  'two Studios started at the same moment get different ports',
  { timeout: 240_000, skip: process.env.REHEARSE_START_REQUIRE_ELECTRON !== '1' && noHeadlessStudio() },
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'rehearse-start-'));
    const started = [];
    const tmp = join(root, 'tmp');
    mkdirSync(tmp);
    try {
      const runs = ['a', 'b'].map((name) => {
        const runDir = join(root, `run-${name}`);
        mkdirSync(runDir);
        return startStudio({ sdk: SDK, project: projectIn(root, name), runDir, env: { ...process.env, TMPDIR: tmp } });
      });
      for (const result of await Promise.allSettled(runs)) {
        if (result.status === 'fulfilled') started.push(result.value);
        else throw result.reason;
      }
      const [first, second] = started;
      console.log(`Studio ports: ${first.port}, ${second.port}`);
      assert.notEqual(first.port, second.port);
      for (const { port } of started) assert.equal((await fetch(`http://127.0.0.1:${port}/api/design`)).ok, true);
    } finally {
      for (const { studio } of started) process.kill(-studio.pid, 'SIGTERM');
      await new Promise((done) => setTimeout(done, 3000));
      rmSync(root, { recursive: true, force: true });
    }
  },
);
