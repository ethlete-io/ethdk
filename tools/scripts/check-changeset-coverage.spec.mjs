import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitEnv, gitSpawn } from './git-test-env.mjs';

const sdk = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const created = [];

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

const ORIGINAL_NOTE = '`no-silent-catch-error` also flags a `try/catch` whose catch ignores the error.';

const changeset = (frontmatter, note = ORIGINAL_NOTE) => `---\n${frontmatter}\n---\n\n${note}\n`;

const REAL_BEFORE = changeset("'@ethlete/eslint-plugin': patch");
const REAL_AFTER = changeset(
  "'ethlete-studio': patch\n'@ethlete/cli': patch",
  'Lint now rejects a try/catch in Studio.',
);

const put = (repo, file, content) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), content);
};

const fixture = (initial, preChangesets = [], setup = () => undefined) => {
  const repo = mkdtempSync(join(tmpdir(), 'changeset-coverage-'));
  created.push(repo);
  mkdirSync(join(repo, 'tools/scripts'), { recursive: true });
  copyFileSync(
    join(sdk, 'tools/scripts/check-changeset-coverage.js'),
    join(repo, 'tools/scripts/check-changeset-coverage.js'),
  );
  put(repo, 'package.json', JSON.stringify({ workspaces: ['libs/*'] }));
  for (const lib of ['eslint-plugin', 'cli', 'design']) {
    put(repo, `libs/${lib}/package.json`, JSON.stringify({ name: `@ethlete/${lib}` }));
  }
  put(repo, '.changeset/pre.json', JSON.stringify({ mode: 'pre', tag: 'next', changesets: preChangesets }));
  put(repo, '.changeset/silent-catch-try-catch.md', initial);
  setup(repo);

  const git = (...args) => gitSpawn(args, { cwd: repo, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.com');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const base = git('rev-parse', 'HEAD').stdout.trim();

  const commit = (change, author = 't') => {
    change(repo);
    git('add', '-A');
    git('-c', `user.name=${author}`, 'commit', '-q', '-m', 'change');
  };

  const check = () =>
    spawnSync('node', ['tools/scripts/check-changeset-coverage.js'], {
      cwd: repo,
      encoding: 'utf8',
      env: gitEnv({ NX_BASE: base, NX_HEAD: 'HEAD' }),
    });

  return { commit, check };
};

const rewrite = (content) => (repo) => put(repo, '.changeset/silent-catch-try-catch.md', content);

describe('check-changeset-coverage dropped changesets', () => {
  test('fails when the range deletes a changeset', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit((repo) => unlinkSync(join(repo, '.changeset/silent-catch-try-catch.md')));

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /silent-catch-try-catch\.md is deleted `@ethlete\/eslint-plugin`/);
    assert.match(result.stderr, /add a new changeset file/);
  });

  test('passes when a release commit consumed the changeset, as in 646d5ef6b', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit((repo) => unlinkSync(join(repo, '.changeset/silent-catch-try-catch.md')), 'github-actions[bot]');

    assert.equal(check().status, 0);
  });

  test('fails when a package entry is removed, as in d7f6169e6', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(rewrite(REAL_AFTER));

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /silent-catch-try-catch\.md no longer lists `@ethlete\/eslint-plugin`/);
  });

  test('passes on a text-only rewrite', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(rewrite(changeset("'@ethlete/eslint-plugin': patch", 'A shorter note.')));

    assert.equal(check().status, 0);
  });

  test('passes when the package entry is kept and another is added', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(rewrite(changeset("'@ethlete/eslint-plugin': patch\n'@ethlete/cli': patch")));

    assert.equal(check().status, 0);
  });

  test('passes when an overwrite is restored inside the range', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(rewrite(REAL_AFTER));
    commit(rewrite(REAL_BEFORE));

    assert.equal(check().status, 0);
  });

  test('passes when a package is added and removed inside the range', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(rewrite(changeset("'@ethlete/eslint-plugin': patch\n'@ethlete/cli': patch")));
    commit(rewrite(REAL_BEFORE));

    assert.equal(check().status, 0);
  });

  test('passes when the package entry follows a package rename, as in ce6cb5daa2', () => {
    const { commit, check } = fixture(changeset("'@ethlete/design': patch"));
    commit((repo) => {
      rmSync(join(repo, 'libs/design'), { recursive: true });
      put(repo, 'libs/studio/package.json', JSON.stringify({ name: '@ethlete/studio' }));
      rewrite(changeset("'@ethlete/studio': patch"))(repo);
    });

    assert.equal(check().status, 0);
  });

  test('fails when a renamed package entry is dropped without the new name', () => {
    const { commit, check } = fixture(changeset("'@ethlete/design': patch\n'@ethlete/cli': patch"));
    commit((repo) => {
      rmSync(join(repo, 'libs/design'), { recursive: true });
      put(repo, 'libs/studio/package.json', JSON.stringify({ name: '@ethlete/studio' }));
      rewrite(changeset("'@ethlete/cli': patch"))(repo);
    });

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /no longer lists `@ethlete\/design`/);
  });

  test('passes when the file is listed in pre.json', () => {
    const { commit, check } = fixture(REAL_BEFORE, ['silent-catch-try-catch']);
    commit(rewrite(REAL_AFTER));

    assert.equal(check().status, 0);
  });

  test('passes when a released changeset is deleted', () => {
    const { commit, check } = fixture(REAL_BEFORE, ['silent-catch-try-catch']);
    commit((repo) => unlinkSync(join(repo, '.changeset/silent-catch-try-catch.md')));

    assert.equal(check().status, 0);
  });
});

describe('check-changeset-coverage docs-only paths', () => {
  const withPackages = (repo) => {
    put(repo, 'package.json', JSON.stringify({ workspaces: ['apps/*', 'libs/*'] }));
    put(repo, 'apps/ethlete-studio/package.json', JSON.stringify({ name: 'ethlete-studio' }));
    put(repo, 'libs/cli/package.json', JSON.stringify({ name: '@ethlete/cli' }));
  };

  test('a plans-only range passes without a changeset', () => {
    const { commit, check } = fixture(REAL_BEFORE, [], withPackages);
    commit((repo) => put(repo, 'plans/a.md', '# A\n'));

    assert.equal(check().status, 0);
  });

  test('a README change in libs/ still needs a changeset', () => {
    const { commit, check } = fixture(REAL_BEFORE, [], withPackages);
    commit((repo) => put(repo, 'libs/cli/README.md', '# cli\n'));

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /@ethlete\/cli changed/);
  });

  test('a Studio code change next to a plan still needs a changeset', () => {
    const { commit, check } = fixture(REAL_BEFORE, [], withPackages);
    commit((repo) => {
      put(repo, 'plans/a.md', '# A\n');
      put(repo, 'apps/ethlete-studio/src/a.ts', 'export const a = 1;\n');
    });

    assert.equal(check().status, 1);
  });
});

describe('check-changeset-coverage new files in .changeset/pre/', () => {
  const JOIN_BLOCKS = '.changeset/pre/rich-text-editor-join-blocks.md';
  const release = (file) => (repo) => {
    mkdirSync(join(repo, '.changeset/pre'), { recursive: true });
    renameSync(join(repo, '.changeset', file), join(repo, '.changeset/pre', file));
  };
  const joinBlocks = (repo) => {
    put(repo, JOIN_BLOCKS, changeset("'@ethlete/cli': patch", 'Fix the editor losing text.'));
    put(repo, 'libs/cli/src/join.ts', 'export const join = 1;\n');
  };

  test('fails when a commit writes its changeset into pre/, as in 2ad5aa7bf0', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(joinBlocks);

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /pre\/rich-text-editor-join-blocks\.md was never an unreleased changeset/);
    assert.match(result.stderr, /directly into `\.changeset\/`/);
  });

  test('fails when another changeset in the range names the same package', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(joinBlocks);
    commit((repo) => put(repo, '.changeset/other.md', changeset("'@ethlete/cli': patch")));

    const result = check();

    assert.equal(result.status, 1);
    assert.match(result.stderr, /pre\/rich-text-editor-join-blocks\.md was never an unreleased changeset/);
  });

  test('passes when the file is moved back inside the range, as in a735b97ce8', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit(joinBlocks);
    commit((repo) => renameSync(join(repo, JOIN_BLOCKS), join(repo, '.changeset/rich-text-editor-join-blocks.md')));

    assert.equal(check().status, 0);
  });

  test('passes when a version commit already ran past the file, as with a1cbcadc4a on the way to main', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit((repo) => {
      joinBlocks(repo);
      put(repo, '.changeset/other.md', changeset("'@ethlete/cli': patch"));
    });
    commit(release('other.md'), 'github-actions[bot]');

    const result = check();

    assert.equal(result.status, 0, result.stderr);
  });

  test('passes when a version commit moves changesets from before and inside the range, as in 7c01dd90b8', () => {
    const { commit, check } = fixture(REAL_BEFORE);
    commit((repo) => put(repo, '.changeset/other.md', changeset("'@ethlete/cli': patch")));
    commit((repo) => {
      release('silent-catch-try-catch.md')(repo);
      release('other.md')(repo);
    }, 'github-actions[bot]');

    const result = check();

    assert.equal(result.status, 0, result.stderr);
  });
});
