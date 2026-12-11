import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AGENT_SILENT_MS, agentSessionFileOf, agentSessionRuns, sessionProcessOf } from './agent-session.mts';

const moduleUrl = new URL('./agent-session.mts', import.meta.url).href;
const record = (designRoot: string) =>
  `import(${JSON.stringify(moduleUrl)}).then(({ recordAgentSession }) => recordAgentSession(${JSON.stringify(designRoot)}))`;

const withDesignRoot = (run: (designRoot: string) => Promise<void> | void) => async () => {
  const project = mkdtempSync(join(tmpdir(), 'agent-session-'));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });

  try {
    await run(designRoot);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
};

const unixOnly = { skip: process.platform !== 'linux' && process.platform !== 'darwin' };

test(
  'a command run through a shell names the process above the shell, and the session ends with that process',
  unixOnly,
  withDesignRoot(async (designRoot) => {
    const command = `"${process.execPath}" -e '${record(designRoot).replaceAll("'", `'\\''`)}'`;
    const agent = spawn(
      process.execPath,
      ['-e', "require('child_process').spawnSync('sh', ['-c', process.argv[1]]); setTimeout(() => {}, 30000)", command],
      { stdio: 'ignore' },
    );
    const file = agentSessionFileOf(designRoot);
    const recordedPid = () => {
      try {
        return JSON.parse(readFileSync(file, 'utf8')).pid;
      } catch {
        return null;
      }
    };

    try {
      for (let tries = 0; tries < 200 && recordedPid() !== agent.pid; tries++)
        await new Promise((done) => setTimeout(done, 50));

      assert.equal(recordedPid(), agent.pid);
      assert.equal(agentSessionRuns(designRoot, 0), true);
      assert.equal(readFileSync(join(designRoot, '..', 'logs', '.gitignore'), 'utf8'), '*\n');

      const exited = new Promise((done) => agent.once('exit', done));
      agent.kill();
      await exited;

      assert.equal(agentSessionRuns(designRoot, Date.now()), false);
    } finally {
      agent.kill();
    }
  }),
);

test(
  'a session that runs but reported nothing for the silent time has ended',
  withDesignRoot((designRoot) => {
    const at = Date.now() - AGENT_SILENT_MS - 1000;
    mkdirSync(join(designRoot, '..', 'logs'), { recursive: true });
    writeFileSync(
      agentSessionFileOf(designRoot),
      JSON.stringify({ pid: process.pid, start: null, at: new Date(at).toISOString() }),
    );

    assert.equal(agentSessionRuns(designRoot, at), false);
    assert.equal(agentSessionRuns(designRoot, Date.now()), true);
  }),
);

test(
  'with no session file, only silence ends a session',
  withDesignRoot((designRoot) => {
    assert.equal(agentSessionRuns(designRoot, Date.now()), true);
    assert.equal(agentSessionRuns(designRoot, Date.now() - AGENT_SILENT_MS - 1), false);
  }),
);

test('the session of this test run is no shell', unixOnly, () => {
  const found = sessionProcessOf(process.pid);

  assert.equal(found?.pid, process.pid);
});
