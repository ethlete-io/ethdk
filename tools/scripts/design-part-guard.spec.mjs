import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitEnv, gitSpawn } from './git-test-env.mjs';
import { tempDir } from './temp-dir.mjs';
import { refusedEntriesOf, stagedEntriesOf } from './design-part-guard.mjs';

const GUARD = resolve(dirname(fileURLToPath(import.meta.url)), 'design-part-guard.mjs');

const B17D568085 = [
  ['A', '.changeset/b977-remove-hold-trigger-part.md'],
  ['M', '.ethlete/design/studio/capabilities.json'],
  ['D', '.ethlete/design/studio/components/hold-trigger/hold-trigger.css'],
  ['D', '.ethlete/design/studio/components/hold-trigger/hold-trigger.ts'],
  ['M', '.ethlete/design/studio/components/sketch-head/sketch-head.ts'],
  ['M', '.ethlete/design/studio/fixtures.ts'],
  ['M', '.ethlete/design/studio/pages/sketches/sketches.ts'],
  ['D', 'apps/ethlete-studio/src/app/design-harness/design-harness-hold-trigger.component.ts'],
  ['M', 'apps/ethlete-studio/src/app/design-harness/design-harness-parts.ts'],
  ['M', 'apps/ethlete-studio/src/app/design-harness/design-harness-samples.ts'],
  ['D', 'apps/ethlete-studio/src/app/design-parts/hold-trigger/hold-trigger.component.spec.ts'],
  ['D', 'apps/ethlete-studio/src/app/design-parts/hold-trigger/hold-trigger.component.ts'],
];

const B17D568085_DESIGN = B17D568085.filter(([, path]) => path.startsWith('.ethlete/'));

const git = (dir, ...args) => {
  const result = gitSpawn(
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      ...args,
    ],
    { cwd: dir, encoding: 'utf8' },
  );

  assert.equal(result.status, 0, result.stderr);

  return result.stdout;
};

const write = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

const repoWith = (paths) => {
  const dir = tempDir('design-part-guard-');

  git(dir, 'init', '-q');
  for (const path of paths) write(dir, path, `old ${path}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'init');

  return dir;
};

const replay = (dir, entries) => {
  for (const [status, path] of entries) {
    if (status === 'D') rmSync(join(dir, path));
    else write(dir, path, `new ${path}\n`);
  }

  git(dir, 'add', '-A');
};

const guard = (dir) => spawnSync(process.execPath, [GUARD], { cwd: dir, encoding: 'utf8', env: gitEnv() });

const approve = (dir, entries) => {
  const log = git(dir, 'rev-parse', '--path-format=absolute', '--git-path', 'et-design-approved.log').trim();
  const lines = entries.map(([status, path]) =>
    status === 'D'
      ? `D ${git(dir, 'rev-parse', `HEAD:${path}`).trim()} ${path}`
      : `M ${git(dir, 'hash-object', path).trim()} ${path}`,
  );

  appendFileSync(log, `${lines.join('\n')}\n`);
};

test('refuses the hand edit and hand delete of b17d568085 and names every design file of it', () => {
  const dir = repoWith(B17D568085.filter(([status]) => status !== 'A').map(([, path]) => path));

  replay(dir, B17D568085);

  const result = guard(dir);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.stderr.split('\n').filter((line) => line.startsWith('  ')),
    B17D568085_DESIGN.map(([status, path]) => `  ${status} ${path}`),
  );
  assert.match(result.stderr, /yarn et:design sketch merge/u);
  assert.match(result.stderr, /yarn et:design part remove/u);
});

test('lets the same commit pass when sketch merge and part remove approved exactly that content', () => {
  const dir = repoWith(B17D568085.filter(([status]) => status !== 'A').map(([, path]) => path));

  replay(dir, B17D568085);
  approve(dir, B17D568085_DESIGN);

  assert.equal(guard(dir).status, 0);
});

test('refuses content edited after its approval', () => {
  const dir = repoWith(B17D568085_DESIGN.map(([, path]) => path));

  replay(dir, B17D568085_DESIGN);
  approve(dir, B17D568085_DESIGN);
  write(dir, '.ethlete/design/studio/components/sketch-head/sketch-head.ts', 'edited by hand\n');
  git(dir, 'add', '-A');

  const result = guard(dir);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /^ {2}M \.ethlete\/design\/studio\/components\/sketch-head\/sketch-head\.ts$/mu);
  assert.doesNotMatch(result.stderr, /hold-trigger/u);
});

test('keeps product root files, sketches, a new part and a new product open to any writer', () => {
  const dir = repoWith([
    '.ethlete/design/studio/merged.json',
    '.ethlete/design/studio/ready.json',
    '.ethlete/design/studio/implemented.json',
    '.ethlete/design/studio/sketches/sketch-head/a/components/sketch-head/sketch-head.ts',
  ]);

  replay(dir, [
    ['M', '.ethlete/design/studio/merged.json'],
    ['M', '.ethlete/design/studio/ready.json'],
    ['M', '.ethlete/design/studio/implemented.json'],
    ['D', '.ethlete/design/studio/sketches/sketch-head/a/components/sketch-head/sketch-head.ts'],
    ['A', '.ethlete/design/studio/components/fresh/fresh.ts'],
    ['A', '.ethlete/design/shop/fixtures.ts'],
    ['A', '.ethlete/design/shop/capabilities.json'],
  ]);

  assert.equal(guard(dir).status, 0);
});

test('refuses a file added by hand to a merged part', () => {
  const entries = stagedEntriesOf(
    [':000000 100644 0000 1111 A', '.ethlete/design/sdk/elements/menu/extra.ts', ''].join('\0'),
  );

  assert.equal(refusedEntriesOf({ entries, approved: '', inHead: () => true }).length, 1);
  assert.equal(
    refusedEntriesOf({ entries, approved: 'M 1111 .ethlete/design/sdk/elements/menu/extra.ts\n', inHead: () => true })
      .length,
    0,
  );
});

test('refuses a deletion approved for other content of the file', () => {
  const entries = stagedEntriesOf(
    [':100644 000000 2222 0000 D', '.ethlete/design/sdk/elements/menu/menu.ts', ''].join('\0'),
  );

  assert.equal(
    refusedEntriesOf({ entries, approved: 'D 3333 .ethlete/design/sdk/elements/menu/menu.ts\n', inHead: () => true })
      .length,
    1,
  );
});

test('guards a `git commit -- <paths>` through the hook, refused by hand and passed once approved', () => {
  const dir = repoWith(B17D568085.filter(([status]) => status !== 'A').map(([, path]) => path));
  const hooks = join(dir, '.hooks');
  const commit = () =>
    gitSpawn(
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@t',
        '-c',
        'commit.gpgsign=false',
        '-c',
        `core.hooksPath=${hooks}`,
        'commit',
        '-qm',
        'b977',
        '--',
        ...B17D568085.map(([, path]) => path),
      ],
      { cwd: dir, encoding: 'utf8' },
    );

  write(dir, '.hooks/pre-commit', `#!/bin/sh\nexec "${process.execPath}" "${GUARD}"\n`);
  spawnSync('chmod', ['+x', join(hooks, 'pre-commit')]);
  replay(dir, B17D568085);

  assert.equal(commit().status, 1);

  approve(dir, B17D568085_DESIGN);

  const approved = commit();

  assert.equal(approved.status, 0, approved.stderr);
});
