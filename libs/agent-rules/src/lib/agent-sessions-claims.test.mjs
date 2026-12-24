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

test('a claim whose paths are committed and clean stops blocking', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts').status, 0);
  writeFileSync(join(cwd, 'src/file.ts'), 'b');
  git('commit', '-qam', 'work');
  const next = agent('claim', 'next', 'src/file.ts');
  assert.equal(next.status, 0, next.stderr);
  assert.doesNotMatch(agent('claims').stdout, /owner/);
});

test('a claim whose path has no commit since the claim keeps blocking', (t) => {
  const { agent } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts').status, 0);
  const next = agent('claim', 'next', 'src/file.ts');
  assert.equal(next.status, 2);
  assert.match(next.stderr, /Claimed by owner: src\/file\.ts/);
});

test('a claim keeps blocking while a claimed path has an uncommitted change', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src/file.ts', 'src/new.ts').status, 0);
  writeFileSync(join(cwd, 'src/file.ts'), 'b');
  writeFileSync(join(cwd, 'src/new.ts'), 'n');
  git('add', 'src/file.ts');
  git('commit', '-qm', 'work');
  const untracked = agent('claim', 'next', 'src/new.ts');
  assert.equal(untracked.status, 2);
  git('add', 'src/new.ts');
  git('commit', '-qm', 'more');
  writeFileSync(join(cwd, 'src/new.ts'), 'edited');
  assert.equal(agent('claim', 'next', 'src/new.ts').status, 2);
  assert.equal(agent('claim', 'next', 'src/file.ts').status, 0);
});

test('a claimed path the agent never touched is free once another path of the claim is committed', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  writeFileSync(join(cwd, 'src/other.ts'), 'o');
  git('add', '.');
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'other'], {
    cwd,
    env: { ...process.env, GIT_COMMITTER_DATE: '2020-01-02T00:00:00Z', GIT_AUTHOR_DATE: '2020-01-02T00:00:00Z' },
  });
  assert.equal(agent('claim', 'owner', 'src/file.ts', 'src/other.ts').status, 0);
  writeFileSync(join(cwd, 'src/file.ts'), 'b');
  git('commit', '-qam', 'work');
  assert.equal(agent('claim', 'next', 'src/other.ts').status, 0);
});

test('a claim ends at the commit even when a later commit by another slice touched the file', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  assert.equal(agent('claim', 'sliceA', 'src/file.ts').status, 0);
  writeFileSync(join(cwd, 'src/file.ts'), 'b');
  git('commit', '-qam', 'slice a');
  writeFileSync(join(cwd, 'src/file.ts'), 'c');
  git('commit', '-qam', 'another slice');
  assert.equal(agent('claim', 'sliceB', 'src/file.ts').status, 0);
});

test('a claimed folder and a claimed name with brackets are free once committed', (t) => {
  const { cwd, agent, git } = claimFixture(t);
  assert.equal(agent('claim', 'owner', 'src').status, 0);
  assert.equal(agent('claim', 'owner', 'lib/[id].ts').status, 0);
  mkdirSync(join(cwd, 'src/deep'));
  mkdirSync(join(cwd, 'lib'));
  writeFileSync(join(cwd, 'src/deep/ä file.ts'), 'b');
  writeFileSync(join(cwd, 'lib/[id].ts'), 'b');
  assert.match(agent('claims').stdout, /^src {2}owner.*\nlib\/\[id\]\.ts {2}owner/);
  git('add', '.');
  git('commit', '-qm', 'work');
  assert.equal(agent('claims').stdout, 'No active claims.\n');
});
