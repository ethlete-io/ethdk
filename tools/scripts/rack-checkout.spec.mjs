import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitEnv, gitSpawn } from './git-test-env.mjs';

const scripts = dirname(fileURLToPath(import.meta.url));
const created = [];

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

const put = (repo, file, content) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), content);
};

const mergeOverRelease = () => {
  const root = mkdtempSync(join(tmpdir(), 'rack-checkout-'));
  created.push(root);
  const source = join(root, 'source');
  mkdirSync(source);
  const git = (cwd, ...args) => {
    const result = gitSpawn(args, { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const commit = (message, author = 't') => {
    git(source, 'add', '-A');
    git(source, '-c', `user.name=${author}`, 'commit', '-q', '-m', message);
  };

  git(source, 'init', '-q', '-b', 'main');
  git(source, 'config', 'user.email', 't@example.com');
  git(source, 'config', 'user.name', 't');
  put(source, 'package.json', JSON.stringify({ workspaces: ['libs/*'] }));
  put(source, 'libs/cli/package.json', JSON.stringify({ name: '@ethlete/cli' }));
  put(source, '.changeset/pre.json', JSON.stringify({ mode: 'pre', tag: 'next', changesets: [] }));
  put(source, '.changeset/a-change.md', "---\n'@ethlete/cli': patch\n---\n\nA note.\n");
  commit('base');
  git(source, 'checkout', '-q', '-b', 'release');
  unlinkSync(join(source, '.changeset/a-change.md'));
  put(source, '.changeset/pre/a-change.md', "---\n'@ethlete/cli': patch\n---\n\nA note.\n");
  commit('release', 'github-actions[bot]');
  put(source, 'plans/b.md', '# B\n');
  commit('plan b');
  git(source, 'checkout', '-q', 'main');
  put(source, 'plans/a.md', '# A\n');
  commit('plan a');
  const parent = git(source, 'rev-parse', 'HEAD');
  git(source, 'merge', '-q', '--no-ff', '-m', 'merge', 'release');
  const merge = git(source, 'rev-parse', 'HEAD');

  const work = join(root, 'work');
  mkdirSync(work);
  git(work, 'init', '-q');
  mkdirSync(join(work, 'tools/scripts'), { recursive: true });
  copyFileSync(join(scripts, 'check-changeset-coverage.js'), join(work, 'tools/scripts/check-changeset-coverage.js'));

  const check = () =>
    spawnSync('node', ['tools/scripts/check-changeset-coverage.js'], {
      cwd: work,
      encoding: 'utf8',
      env: gitEnv({ NX_BASE: parent, NX_HEAD: merge }),
    });
  const checkoutWith = (script) =>
    spawnSync('bash', ['-c', script], { encoding: 'utf8', env: gitEnv({ GUARD: join(scripts, 'remote-guard.sh') }) });

  return { source, work, merge, check, checkoutWith };
};

test('a depth-2 fetch hides the release commit behind the second parent and the check goes red', () => {
  const { source, work, merge, check } = mergeOverRelease();
  const fetched = gitSpawn(['-C', work, 'fetch', '--quiet', '--force', '--depth', '2', source, merge], {
    encoding: 'utf8',
  });
  assert.equal(fetched.status, 0, fetched.stderr);
  gitSpawn(['-C', work, 'checkout', '--quiet', '--force', '--detach', 'FETCH_HEAD']);

  const result = check();

  assert.equal(result.status, 1);
  assert.match(result.stderr, /a-change\.md is deleted/);
});

test('rr_checkout holds the whole history of a merge, also over an earlier shallow fetch', () => {
  const { source, work, merge, check, checkoutWith } = mergeOverRelease();
  gitSpawn(['-C', work, 'fetch', '--quiet', '--depth', '2', source, merge]);

  const checkedOut = checkoutWith(`. "$GUARD"; rr_checkout ${JSON.stringify(work)} ${JSON.stringify(source)} ${merge}`);
  assert.equal(checkedOut.status, 0, checkedOut.stderr);

  const result = check();

  assert.equal(result.status, 0, result.stderr);
});

test('rr_checkout repacks piled-up fetch packs and writes a commit-graph', () => {
  const { source, work, merge, checkoutWith } = mergeOverRelease();
  const commits = gitSpawn(['-C', source, 'rev-list', '--reverse', merge], { encoding: 'utf8' })
    .stdout.trim()
    .split('\n');
  for (const sha of commits) gitSpawn(['-C', work, '-c', 'fetch.unpackLimit=1', 'fetch', '--quiet', source, sha]);
  for (let index = 0; index < 6; index += 1) {
    put(source, `extra/${index}.md`, `${index}\n`);
    gitSpawn(['-C', source, 'add', '-A']);
    gitSpawn(['-C', source, 'commit', '-q', '-m', `extra ${index}`]);
    gitSpawn(['-C', work, '-c', 'fetch.unpackLimit=1', 'fetch', '--quiet', source, 'HEAD']);
  }
  const packs = () => readdirSync(join(work, '.git/objects/pack')).filter((name) => name.endsWith('.pack')).length;
  assert.ok(packs() > 8, `expected more than 8 packs before, got ${packs()}`);

  const checkedOut = checkoutWith(`. "$GUARD"; rr_checkout ${JSON.stringify(work)} ${JSON.stringify(source)} ${merge}`);
  assert.equal(checkedOut.status, 0, checkedOut.stderr);

  assert.equal(packs(), 1);
  assert.ok(existsSync(join(work, '.git/objects/info/commit-graphs/commit-graph-chain')));
});

test('rr_checkout fetches into a fresh checkout', () => {
  const { source, work, merge, check, checkoutWith } = mergeOverRelease();

  const checkedOut = checkoutWith(`. "$GUARD"; rr_checkout ${JSON.stringify(work)} ${JSON.stringify(source)} ${merge}`);
  assert.equal(checkedOut.status, 0, checkedOut.stderr);

  assert.equal(check().status, 0);
});

const mirrorPair = () => {
  const root = mkdtempSync(join(tmpdir(), 'rack-copy-'));
  created.push(root);
  const mirror = join(root, 'mirror');
  const local = join(root, 'local');
  mkdirSync(join(local, 'objects'), { recursive: true });
  put(mirror, 'objects/pack/pack-1.pack', 'pack');
  put(mirror, 'objects/pack/pack-1.idx', 'idx');
  put(mirror, 'objects/ab/cdef', 'loose');
  const copy = () =>
    spawnSync('bash', ['-c', `. "$GUARD"; rr_copy_objects ${JSON.stringify(mirror)} ${JSON.stringify(local)}`], {
      encoding: 'utf8',
      env: gitEnv({ GUARD: join(scripts, 'remote-guard.sh') }),
    });
  return { mirror, local, copy };
};

// An unreadable file stands for one that git renames between the listing and the read: the copy fails if it opens it.
const unreadable = (repo, file) => {
  put(repo, file, 'partial');
  chmodSync(join(repo, file), 0o000);
};

const asRoot = process.getuid?.() === 0 && 'root reads every file';

test("rr_copy_objects leaves git's temporary files out", { skip: asRoot }, () => {
  const { mirror, local, copy } = mirrorPair();
  const temporary = [
    'objects/pack/tmp_pack_t9ETM7',
    'objects/pack/tmp_idx_a1',
    'objects/pack/tmp_rev_a1',
    'objects/ab/tmp_obj_a1',
    'objects/pack/.tmp-12-pack-1.pack',
    'objects/pack/pack-2.keep',
    'objects/info/commit-graphs/commit-graph-chain.lock',
  ];
  for (const file of temporary) unreadable(mirror, file);

  const result = copy();

  assert.equal(result.status, 0, result.stderr);
  for (const file of temporary) assert.ok(!existsSync(join(local, file)), file);
  for (const file of ['objects/pack/pack-1.pack', 'objects/pack/pack-1.idx', 'objects/ab/cdef'])
    assert.ok(existsSync(join(local, file)), file);
});

test('rr_copy_objects fails when a finished pack cannot be copied', { skip: asRoot }, () => {
  const { mirror, copy } = mirrorPair();
  chmodSync(join(mirror, 'objects/pack/pack-1.pack'), 0o000);

  const result = copy();

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /pack-1\.pack/);
});

test('rr_copy_objects replaces a changed read-only commit-graph file', () => {
  const { mirror, local, copy } = mirrorPair();
  const graph = 'objects/info/commit-graphs/commit-graph-chain';
  put(local, graph, 'old');
  utimesSync(join(local, graph), new Date(0), new Date(0));
  chmodSync(join(local, graph), 0o444);
  put(mirror, graph, 'new');

  const result = copy();

  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(local, graph), 'utf8'), 'new');
});

test('rr_checkout fetches only new objects after a checkout of an unrelated history', () => {
  const { source, work, merge, checkoutWith } = mergeOverRelease();
  const run = (...args) => gitSpawn(['-C', source, ...args], { encoding: 'utf8' }).stdout.trim();
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
  const unrelated = run(...identity, 'commit-tree', `${merge}^{tree}`, '-m', 'unrelated');
  const next = run(...identity, 'commit-tree', `${merge}^{tree}`, '-p', merge, '-m', 'next');
  const checkout = (sha) => `rr_checkout ${JSON.stringify(work)} ${JSON.stringify(source)} ${sha}`;

  const result = checkoutWith(
    `. "$GUARD"; ${checkout(merge)} && ${checkout(unrelated)} && export GIT_TRACE_PACKET=1 && ${checkout(next)}`,
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, new RegExp(`fetch> have ${merge}`));
});
