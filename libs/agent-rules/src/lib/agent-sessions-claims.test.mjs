import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../content/skills/agent-sessions/agent-sessions.mjs', import.meta.url));

test('a claim held by an exited agent no longer blocks another agent', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'agent-claims-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, AGENT_MAILBOX: join(cwd, 'mailbox.jsonl'), CLAUDE_PID: '', TMUX: '', TMUX_PANE: '' };
  const options = { cwd, env, encoding: 'utf8' };
  const owner = spawnSync(
    process.execPath,
    [
      '-e',
      `const { spawnSync } = require('node:child_process');
      const { equal, match } = require('node:assert/strict');
      const run = (...args) => spawnSync(process.execPath, [process.argv[1], ...args], { encoding: 'utf8' });
      process.env.CLAUDE_PID = String(process.pid);
      equal(run('claim', 'owner', 'src').status, 0);
      const conflict = run('claim', 'next', 'src/file.ts');
      equal(conflict.status, 2, conflict.stderr);
      match(conflict.stderr, /Claimed by owner: src/);
      process.stdout.write(conflict.stderr);`,
      script,
    ],
    options,
  );
  assert.equal(owner.status, 0, owner.stderr);
  t.diagnostic(owner.stdout.trim());

  const next = spawnSync(process.execPath, [script, 'claim', 'next', 'src/file.ts'], options);
  assert.equal(next.status, 0, next.stderr);
  const claims = spawnSync(process.execPath, [script, 'claims'], options);
  assert.equal(claims.status, 0, claims.stderr);
  assert.match(claims.stdout, /^src\/file\.ts {2}next {2}until [^\n]+\n$/);
  t.diagnostic(claims.stdout.trim());
});
