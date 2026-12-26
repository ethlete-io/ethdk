import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

const claimFixture = (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'agent-claims-git-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, AGENT_MAILBOX: join(cwd, 'mailbox.jsonl'), CLAUDE_PID: '', TMUX: '', TMUX_PANE: '' };
  const run = (command, ...args) => spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  const agent = (...args) => run(process.execPath, script, ...args);
  const git = (...args) => run('git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args);
  git('init', '-q');
  mkdirSync(join(cwd, 'src'));
  writeFileSync(join(cwd, 'src/file.ts'), 'a');
  const past = { ...env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z', GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z' };
  spawnSync('git', ['add', '.'], { cwd, env });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init'], { cwd, env: past });
  return { cwd, agent, git };
};

test('a claim outlives a commit another agent makes on its paths', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts', 'src/other.ts').status, 0);
  writeFileSync(join(cwd, 'src/file.ts'), 'b');
  git('commit', '-qam', 'work of another agent');

  for (const path of ['src/file.ts', 'src/other.ts']) {
    const next = agent('claim', 'next', path);
    assert.equal(next.status, 2, `${path} is free`);
    assert.match(next.stderr, new RegExp(`Claimed by owner: ${path}`));
  }
});

test('a claim ends with the release of its name', (t) => {
  const { agent } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts', 'src/other.ts').status, 0);
  assert.equal(agent('release', 'owner', 'src/file.ts').status, 0);
  assert.equal(agent('claim', 'next', 'src/other.ts').status, 2);
  assert.equal(agent('release', 'owner').status, 0);
  assert.equal(agent('claims').stdout, 'No active claims.\n');
});

test('a claim ends at its expiry time', (t) => {
  const { agent } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts', '--ttl', '0').status, 0);
  assert.equal(agent('claim', 'next', 'src/file.ts').status, 0);
});
