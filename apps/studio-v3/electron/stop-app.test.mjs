import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { stopApp } from './fixtures/stop-app.mjs';

const orphanedGroup = async (t, onTerm) => {
  const member = `process.on('SIGTERM', () => { ${onTerm} }); setInterval(() => {}, 1000); console.log('ready');`;
  const launcher = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(member)}], { stdio: 'inherit' }).unref();`;
  const app = spawn(process.execPath, ['-e', launcher], { detached: true, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => {
    try {
      process.kill(-app.pid, 'SIGKILL');
    } catch {
      return;
    }
  });
  let output = '';
  app.stdout.on('data', (chunk) => (output += chunk));
  await Promise.all([once(app, 'exit'), once(app.stdout, 'data')]);

  return { app, closed: once(app, 'close').then(() => output) };
};

const assertGroupGone = (app) => assert.throws(() => process.kill(-app.pid, 0), { code: 'ESRCH' });

test('a group whose launcher is already dead is asked to end', { timeout: 30_000 }, async (t) => {
  const { app, closed } = await orphanedGroup(t, `console.log('asked'); process.exit();`);
  await stopApp(app);
  assertGroupGone(app);
  assert.equal(await closed, 'ready\nasked\n');
});

test('a group whose launcher is already dead is killed when it does not end', { timeout: 30_000 }, async (t) => {
  const { app } = await orphanedGroup(t, '');
  await stopApp(app, { termMs: 200 });
  assertGroupGone(app);
});
