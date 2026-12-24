import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { scopeSelfLinks, scopeSelfLinksMessage } from './commit-export.mjs';
import { gitEnv } from './git-test-env.mjs';
import { removeScratch, scratchArgsOf, scratchCheckout, storeEscapes } from './scratch-checkout.mjs';

const tempFor = (t, prefix) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const makeRepo = (t) => {
  const repo = tempFor(t, 'scratch-spec-');
  const git = (...args) => spawnSync('git', args, { cwd: repo, env: gitEnv(), encoding: 'utf8' });
  git('init', '-q');
  writeFileSync(join(repo, 'a.txt'), 'committed');
  git('add', 'a.txt');
  // `git commit` starts a detached `git maintenance run --auto`; while it runs, rmSync can leave the repo in /tmp.
  git('-c', 'maintenance.auto=false', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  mkdirSync(join(repo, 'node_modules/@types/node'), { recursive: true });
  mkdirSync(join(repo, 'node_modules/@babel/core'), { recursive: true });
  return repo;
};

const listing = (dir) => readdirSync(dir, { recursive: true }).sort();

test('scopeSelfLinks passes a clean node_modules', (t) => {
  const repo = makeRepo(t);
  assert.deepEqual(scopeSelfLinks(repo), []);
});

test('scopeSelfLinks names a planted scope self-link', (t) => {
  const repo = makeRepo(t);
  const link = join(repo, 'node_modules/@types/@types');
  symlinkSync(join(repo, 'node_modules/@types'), link);
  assert.deepEqual(scopeSelfLinks(repo), [link]);
  assert.match(scopeSelfLinksMessage([link]), new RegExp(link));
});

test('scopeSelfLinks flags a link to an ancestor and ignores a link to a sibling', (t) => {
  const repo = makeRepo(t);
  const up = join(repo, 'node_modules/@babel/up');
  symlinkSync('../../node_modules', up);
  symlinkSync('../@types/node', join(repo, 'node_modules/@babel/node'));
  assert.deepEqual(scopeSelfLinks(repo), [up]);
});

test('scratchCheckout copies uncommitted edits, links dependencies and leaves node_modules unchanged', (t) => {
  const repo = makeRepo(t);
  writeFileSync(join(repo, 'a.txt'), 'edited');
  writeFileSync(join(repo, 'b.txt'), 'untracked');
  const before = listing(join(repo, 'node_modules'));
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.deepEqual(scratchCheckout(repo, dir), { dir });
  assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'edited');
  assert.equal(readFileSync(join(dir, 'b.txt'), 'utf8'), 'untracked');
  assert.equal(lstatSync(join(dir, 'node_modules/@types/node')).isSymbolicLink(), true);
  assert.deepEqual(listing(join(repo, 'node_modules')), before);
  assert.deepEqual(scopeSelfLinks(repo), []);
});

test('scratchCheckout names the source repo as origin of the copy and lets nothing be pushed there', (t) => {
  const repo = makeRepo(t);
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  scratchCheckout(repo, dir);
  const git = (...args) => spawnSync('git', args, { cwd: dir, env: gitEnv(), encoding: 'utf8' });
  assert.equal(git('config', 'remote.origin.url').stdout.trim(), realpathSync(repo));
  assert.notEqual(git('push', 'origin', 'HEAD:refs/heads/from-scratch').status, 0);
});

test('scratchCheckout --commit copies the files of that commit, never the working tree, and records its hash', (t) => {
  const repo = makeRepo(t);
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
  writeFileSync(join(repo, 'a.txt'), 'edited');
  writeFileSync(join(repo, 'b.txt'), 'untracked');
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.deepEqual(scratchCheckout(repo, dir, { commit: 'HEAD' }), { dir });
  assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'committed');
  assert.equal(existsSync(join(dir, 'b.txt')), false);
  assert.equal(readFileSync(join(dir, '.scratch-source-commit'), 'utf8'), `${head}\n`);
  assert.equal(lstatSync(join(dir, 'node_modules/@types/node')).isSymbolicLink(), true);
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: dir, env: gitEnv(), encoding: 'utf8' });
  assert.equal(status.stdout, '');
});

test('scratchCheckout --commit refuses an unknown revision and creates nothing', (t) => {
  const repo = makeRepo(t);
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.match(scratchCheckout(repo, dir, { commit: 'no-such-rev' }).error, /no-such-rev names no commit/);
  assert.equal(existsSync(dir), false);
});

test('scratchCheckout makes the copy its own git repo with a clean tree, so git-keyed harness builds are reused', (t) => {
  const repo = makeRepo(t);
  writeFileSync(join(repo, 'a.txt'), 'edited');
  writeFileSync(join(repo, 'b.txt'), 'untracked');
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.deepEqual(scratchCheckout(repo, dir), { dir });
  const git = (...args) => spawnSync('git', args, { cwd: dir, env: gitEnv(), encoding: 'utf8' }).stdout.trim();
  assert.equal(git('rev-parse', '--show-toplevel'), realpathSync(dir));
  assert.equal(git('show', 'HEAD:a.txt'), 'edited');
  assert.equal(git('show', 'HEAD:b.txt'), 'untracked');
  assert.equal(git('status', '--porcelain', '--untracked-files=all'), '');
});

test('scratchCheckout puts the commit of the copy on top of the source commit, so a remote machine needs only new objects', (t) => {
  const repo = makeRepo(t);
  const gitIn = (cwd, ...args) => spawnSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8' }).stdout.trim();
  writeFileSync(join(repo, '.gitignore'), 'node_modules\nignored.txt\n');
  writeFileSync(join(repo, 'ignored.txt'), 'tracked all the same');
  gitIn(repo, 'add', '--force', 'ignored.txt', '.gitignore');
  gitIn(repo, '-c', 'maintenance.auto=false', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'second');
  const head = gitIn(repo, 'rev-parse', 'HEAD');
  const root = tempFor(t, 'scratch-out-');
  const [ofCommit, ofTree, ofCopy] = ['commit', 'tree', 'copy'].map((name) => join(root, name));
  writeFileSync(join(repo, 'a.txt'), 'edited');
  scratchCheckout(repo, ofCommit, { commit: 'HEAD' });
  scratchCheckout(repo, ofTree);
  assert.equal(gitIn(ofCommit, 'rev-parse', 'HEAD~1'), head);
  assert.equal(gitIn(ofCommit, 'diff', '--name-only', 'HEAD~1'), '');
  assert.equal(gitIn(ofTree, 'rev-parse', 'HEAD~1'), head);
  assert.equal(gitIn(ofTree, 'diff', '--name-only', 'HEAD~1'), 'a.txt');

  scratchCheckout(ofTree, ofCopy);
  removeScratch(ofTree);
  assert.equal(gitIn(ofCopy, 'rev-list', '--count', 'HEAD'), '1');
  assert.equal(gitIn(ofCopy, 'show', 'HEAD:a.txt'), 'edited');
});

test('scratchCheckout leaves out a stray scratch copy in the working tree, so Nx sees each project once', (t) => {
  const repo = makeRepo(t);
  writeFileSync(join(repo, '.gitignore'), 'node_modules\n');
  writeFileSync(join(repo, 'project.json'), '{"name":"app"}');
  const other = makeRepo(t);
  writeFileSync(join(other, 'project.json'), '{"name":"app"}');
  assert.deepEqual(scratchCheckout(other, join(repo, 'stray')), { dir: join(repo, 'stray') });
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.deepEqual(scratchCheckout(repo, dir), { dir });
  assert.equal(readFileSync(join(dir, 'project.json'), 'utf8'), '{"name":"app"}');
  assert.equal(existsSync(join(dir, 'stray')), false);
});

test('scratchCheckout refuses a dir inside the checkout and leaves nothing behind', (t) => {
  const repo = makeRepo(t);
  const result = scratchCheckout(repo, join(repo, 'inner'));
  assert.match(result.error, /lies inside the checkout/);
  assert.equal(existsSync(join(repo, 'inner')), false);
});

test('scratchCheckout turns the Nx daemon off in the copy, so no nx@latest install is left in /tmp', (t) => {
  const repo = makeRepo(t);
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  scratchCheckout(repo, dir);
  assert.equal(readFileSync(join(dir, '.local.env'), 'utf8'), 'NX_DAEMON=false\n');
});

test('scratchCheckout gives the scratch its own shot store, never a link into the source', (t) => {
  const repo = makeRepo(t);
  writeFileSync(join(repo, '.gitignore'), 'node_modules\n');
  mkdirSync(join(repo, 'node_modules/.design-explore/live'), { recursive: true });
  writeFileSync(join(repo, 'node_modules/.design-explore/live/shot.png'), 'live');
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  assert.deepEqual(scratchCheckout(repo, dir), { dir });
  const store = join(dir, 'node_modules/.design-explore');
  assert.equal(lstatSync(store).isSymbolicLink(), false);
  assert.deepEqual(readdirSync(store), []);
  writeFileSync(join(store, 'scratch.png'), 'scratch');
  assert.deepEqual(readdirSync(join(repo, 'node_modules/.design-explore')), ['live']);
  assert.equal(storeEscapes(repo, dir), undefined);
});

test('storeEscapes names a store that resolves into the source checkout', (t) => {
  const repo = makeRepo(t);
  mkdirSync(join(repo, 'node_modules/.design-explore'), { recursive: true });
  const dir = tempFor(t, 'scratch-out-');
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(join(repo, 'node_modules/.design-explore'), join(dir, 'node_modules/.design-explore'));
  assert.match(storeEscapes(repo, dir), /inside the main checkout/);
});

test('scratchArgsOf takes no flag for a dir, keeps scratch copies out of the temp dir and defaults to the home disk', () => {
  const where = { home: '/home/u', temp: '/tmp', now: 7 };
  assert.equal(scratchArgsOf(['--help'], where).code, 0);
  assert.equal(scratchArgsOf(['-x'], where).code, 2);
  assert.equal(scratchArgsOf(['/tmp/copy'], where).code, 2);
  assert.equal(scratchArgsOf(['/tmp'], where).code, 2);
  assert.deepEqual(scratchArgsOf(['/tmpfoo'], where), { dir: '/tmpfoo' });
  assert.deepEqual(scratchArgsOf([], where), { dir: '/home/u/.cache/ethlete-scratch/scratch-7' });
  assert.deepEqual(scratchArgsOf(['--remove', '/home/u/s'], where), { remove: '/home/u/s' });
  assert.equal(scratchArgsOf(['--remove'], where).code, 2);
  assert.deepEqual(scratchArgsOf(['--commit', 'next', '/home/u/s'], where), { dir: '/home/u/s', commit: 'next' });
  assert.deepEqual(scratchArgsOf(['--commit', 'HEAD'], where), {
    dir: '/home/u/.cache/ethlete-scratch/scratch-7',
    commit: 'HEAD',
  });
  assert.equal(scratchArgsOf(['--commit'], where).code, 2);
  assert.equal(scratchArgsOf(['--commit', 'HEAD', '/tmp/copy'], where).code, 2);
});

test('scratchArgsOf takes --commit after the dir with the same result, and refuses any other extra argument', () => {
  const where = { home: '/home/u', temp: '/tmp', now: 7 };
  assert.deepEqual(scratchArgsOf(['/home/u/s', '--commit', 'next'], where), { dir: '/home/u/s', commit: 'next' });
  assert.deepEqual(
    scratchArgsOf(['/home/u/s', '--commit', 'next'], where),
    scratchArgsOf(['--commit', 'next', '/home/u/s'], where),
  );
  assert.equal(scratchArgsOf(['/home/u/s', '/home/u/t'], where).code, 2);
  assert.equal(scratchArgsOf(['/home/u/s', 'extra'], where).code, 2);
  assert.equal(scratchArgsOf(['/home/u/s', '--commit', 'HEAD', 'extra'], where).code, 2);
  assert.equal(scratchArgsOf(['/home/u/s', '--verbose'], where).code, 2);
  assert.equal(scratchArgsOf(['/home/u/s', '--commit', 'a', '--commit', 'b'], where).code, 2);
  assert.equal(scratchArgsOf(['--remove', '/home/u/s', 'extra'], where).code, 2);
  assert.equal(scratchArgsOf(['--remove', '/home/u/s', '--commit', 'HEAD'], where).code, 2);
});

test('removeScratch removes a scratch copy and refuses any other dir', (t) => {
  const repo = makeRepo(t);
  const other = tempFor(t, 'scratch-other-');
  const dir = join(tempFor(t, 'scratch-out-'), 'copy');
  scratchCheckout(repo, dir);

  assert.match(removeScratch(other).error, /no scratch checkout/);
  assert.equal(readdirSync(other).length, 0);
  assert.deepEqual(removeScratch(dir), { removed: dir });
  assert.throws(() => readdirSync(dir));
});

test('scratchCheckout deletes sibling copies older than 7 days that no process uses, and nothing else', (t) => {
  const repo = makeRepo(t);
  const root = tempFor(t, 'scratch-out-');
  const old = Date.now() - 8 * 24 * 60 * 60 * 1000;
  const sibling = (name, { marked = true, at = old } = {}) => {
    const path = join(root, name);
    mkdirSync(path);
    if (marked) writeFileSync(join(path, '.scratch-checkout'), '');
    utimesSync(path, at / 1000, at / 1000);
    return path;
  };
  const expired = sibling('expired');
  const used = sibling('used');
  const fresh = sibling('fresh', { at: Date.now() });
  const foreign = sibling('foreign', { marked: false });
  const dir = join(root, 'copy');

  assert.deepEqual(scratchCheckout(repo, dir, { expire: { running: [join(used, 'libs')] } }), { dir });
  assert.equal(existsSync(expired), false);
  assert.deepEqual([used, fresh, foreign, dir].map(existsSync), [true, true, true, true]);
});
