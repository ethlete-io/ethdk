import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { windowNameArgs, windowNameOf } from '../../content/skills/agent-sessions/window-name.mjs';

test('names windows after the existing role flag, role prompt, or session name', () => {
  assert.equal(windowNameOf({ role: 'builder', prompt: '/doc-agent', session: 'claude' }), 'builder');
  assert.equal(windowNameOf({ prompt: '/doc-agent', session: 'claude' }), 'doc');
  assert.equal(windowNameOf({ prompt: '/builder-agent continue', session: 'claude' }), 'builder');
  assert.equal(windowNameOf({ session: 'designer-2@ethlete-sdk' }), 'designer');
  assert.equal(windowNameOf({ session: 'claude' }), undefined);
});

test('uses the restart prompt to rename the window and keeps the role on a later restart', () => {
  assert.equal(windowNameOf({ prompt: '/handoff resume doc-agent-next', current: 'builder' }), 'doc');
  assert.equal(windowNameOf({ prompt: '/handoff resume builder-next', current: 'doc' }), 'builder');
  assert.equal(windowNameOf({ prompt: '/handoff resume designer-next', current: 'doc' }), 'designer');
  assert.equal(windowNameOf({ current: 'doc', savedRole: 'builder', session: 'claude' }), 'doc');
  assert.equal(windowNameOf({ current: 'claude', savedRole: 'builder', session: 'claude' }), 'builder');
  assert.equal(windowNameOf({ role: 'none', current: 'builder', session: 'claude' }), 'claude');
});

test('renames the target window and disables automatic rename only there', () => {
  const target = '=claude@ethlete-sdk:';
  assert.deepEqual(windowNameArgs(target, 'builder'), [
    ['rename-window', '-t', target, 'builder'],
    ['set-option', '-w', '-t', target, 'automatic-rename', 'off'],
  ]);
  assert.deepEqual(windowNameArgs(target, undefined), []);
});

test('run names the builder window and restart renames it to doc', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'agent-window-name-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const log = join(cwd, 'tmux.jsonl');
  writeFileSync(
    join(cwd, 'tmux'),
    `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const log = ${JSON.stringify(log)};
fs.appendFileSync(log, JSON.stringify(args) + '\\n');
if (args[0] === 'has-session') {
  const target = args[2].slice(1);
  const calls = fs.readFileSync(log, 'utf8').trim().split('\\n').map(JSON.parse);
  process.exitCode = calls.some((call) => call[0] === 'new-session' && call[3] === target) ? 0 : 1;
}
`,
    { mode: 0o700 },
  );
  const script = fileURLToPath(new URL('../../content/skills/agent-sessions/agent-sessions.mjs', import.meta.url));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      env: {
        ...process.env,
        PATH: cwd,
        TMUX: '',
        TMUX_PANE: '',
        AGENT_MAILBOX: join(cwd, 'mailbox.jsonl'),
        AGENT_RUN_EXIT_CHECK_MS: '0',
        AGENT_RESTART_RESUME_WAIT_MS: '0',
        NODE_TEST_CONTEXT: undefined,
      },
      encoding: 'utf8',
      timeout: 15_000,
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
  };
  run('run', 'claude', '--role', 'builder', process.execPath);
  run('restart', 'claude', '--now', '--after', '0', '/doc-agent');
  const calls = readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
  const target = `=claude@${basename(cwd)}:`;
  assert.deepEqual(
    calls.filter(([command]) => command === 'rename-window'),
    [
      ['rename-window', '-t', target, 'builder'],
      ['rename-window', '-t', target, 'doc'],
    ],
  );
  assert.equal(calls.filter((call) => call.join(' ') === `set-option -w -t ${target} automatic-rename off`).length, 2);
});
