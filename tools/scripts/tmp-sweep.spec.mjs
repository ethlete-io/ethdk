import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from './temp-dir.mjs';
import {
  boundedCacheTargets,
  isSweptTmpName,
  openPathsOf,
  removeRunTmp,
  runTmpDir,
  sweepTargets,
  unitFiles,
} from './tmp-sweep.mjs';

const HOUR = 60 * 60 * 1000;
const now = Date.now();
const old = (path) => {
  const time = new Date(now - 7 * HOUR);
  utimesSync(path, time, time);
};
const later = now + 7 * HOUR;
const freshAtLater = (path) => utimesSync(path, new Date(later), new Date(later));

test('the /tmp names it sweeps are our test folders, and caches stay', () => {
  for (const name of [
    'tmp-2431782-0rWhoB7wFpK9',
    'et-design-visible-change-AbC123',
    'cli-design-system-x1Y2z3',
    'studio-canvas-e2e-build-q',
    'commit-export-spec-abc',
    'playwright-artifacts-Xyz789',
    'archive-cli-a1B2c3',
    'wf-ZtN0x1',
    'staged-typecheck-20Pfs2',
    'push-suite-HEAD-prebFx',
    'push-suite-6a83787412c4-Ab12Cd',
    'studio-section-round-Wwlzwm',
    'studio-v3-further-flow-518LRj',
    'studio-a-name-no-list-knows-a1b2c3',
    'studio-Xy12ab',
  ])
    assert.ok(isSweptTmpName(name), name);
  for (const name of [
    'node-compile-cache',
    'et-design-harness-cache',
    'jest_rs',
    'claude-1000',
    'et-design',
    'wf-toolong1',
    'archive-cli-a1B2c3-extra',
    'yarn--1794358690848-0.32',
    'playwright_chromiumdev_profile-abc',
    'e2e-tokens-abcdef',
    'cli1-tsc',
    'studio-v2-pictures',
    'studio-design',
    'studio-shared',
    'studio-shot-build2',
    'studio-backup-202612',
    'studio-v3-Ab12Cd-copy',
    'my-studio-v3-Ab12Cd',
  ])
    assert.ok(!isSweptTmpName(name), name);
});

test('a /tmp folder goes only when nothing in it changed for 6 h and no process uses it', () => {
  const tmpRoot = tempDir('tmp-sweep-root-');
  const make = (name, fresh = false) => {
    const dir = join(tmpRoot, name);
    mkdirSync(dir);
    writeFileSync(join(dir, 'f'), '');
    if (fresh) freshAtLater(join(dir, 'f'));
    old(dir);
    return dir;
  };
  const stale = make('cli-stale-aaaaaa');
  make('cli-fresh-inside-bbbbbb', true);
  const used = make('cli-used-cccccc');
  make('node-compile-cache');
  make('unknown-dddddd');

  const targets = sweepTargets({ tmpRoot, now: later, openPaths: [join(used, 'f')] });

  assert.deepEqual(targets, [stale]);
});

test('a folder that a running process names in its arguments or environment stays', () => {
  const tmpRoot = tempDir('tmp-sweep-named-');
  const make = (name) => {
    const dir = join(tmpRoot, name);
    mkdirSync(dir);
    old(dir);
    return dir;
  };
  const stale = make('studio-v3-ended-Ab12Cd');
  const named = make('studio-v3-running-Ab12Cd');

  const targets = sweepTargets({
    tmpRoot,
    now: later,
    openPaths: [],
    processes: [{ pid: 1, text: `node\0TMPDIR=${named}\0` }],
  });

  assert.deepEqual(targets, [stale]);
});

test('a cache over its limit loses its least recently used files, but none a run used in the last hour', () => {
  const tmpRoot = tempDir('tmp-sweep-cache-');
  const cache = join(tmpRoot, 'jest_rs');
  mkdirSync(join(cache, 'aa'), { recursive: true });
  const file = (name, readHoursAgo, writtenHoursAgo = readHoursAgo) => {
    const path = join(cache, 'aa', name);
    writeFileSync(path, '');
    utimesSync(path, new Date(later - readHoursAgo * HOUR), new Date(later - writtenHoursAgo * HOUR));
    return path;
  };
  const oldest = file('oldest', 6);
  const older = file('older', 5);
  file('read-again', 2, 6);
  const open = file('open', 6);
  file('now', 0);
  const targetsAt = (limit, openPaths = [open]) =>
    boundedCacheTargets({ tmpRoot, now: later, openPaths, names: ['jest_rs', 'missing'], limit });

  assert.deepEqual(targetsAt(7), []);
  assert.deepEqual(targetsAt(6), [oldest, older, join(cache, 'aa', 'read-again')]);
  assert.deepEqual(targetsAt(6, null), []);
});

test('a cache is cut to half its limit, so the next hours do not cut it again', () => {
  const tmpRoot = tempDir('tmp-sweep-half-');
  const cache = join(tmpRoot, 'node-compile-cache');
  mkdirSync(cache);
  for (let i = 0; i < 20; i++) {
    const path = join(cache, `f${i}`);
    writeFileSync(path, '');
    utimesSync(path, new Date(later - (24 - i) * HOUR), new Date(later - (24 - i) * HOUR));
  }

  const targets = boundedCacheTargets({ tmpRoot, now: later, openPaths: [], names: ['node-compile-cache'], limit: 10 });

  assert.equal(targets.length, 16);
  assert.ok(targets.includes(join(cache, 'f0')));
  assert.ok(!targets.includes(join(cache, 'f19')));
});

test('in the Claude temp dir stale entries go at any depth, while a live session dir stays', () => {
  const claudeTmp = tempDir('tmp-sweep-claude-');
  const live = join(claudeTmp, 'claude-1000', 'project', 'live-session');
  const ended = join(claudeTmp, 'claude-1000', 'project', 'ended-session');
  mkdirSync(join(live, 'tasks'), { recursive: true });
  mkdirSync(join(ended, 'tasks'), { recursive: true });
  writeFileSync(join(live, 'tasks', 'now.output'), '');
  writeFileSync(join(live, 'tasks', 'old.output'), '');
  writeFileSync(join(live, 'tasks', 'open.output'), '');
  writeFileSync(join(ended, 'tasks', 'a.output'), '');
  freshAtLater(join(live, 'tasks', 'now.output'));
  for (const path of [
    join(live, 'tasks', 'old.output'),
    join(live, 'tasks', 'open.output'),
    join(ended, 'tasks', 'a.output'),
    join(ended, 'tasks'),
    ended,
  ])
    old(path);

  const targets = sweepTargets({
    tmpRoot: tempDir('tmp-sweep-empty-'),
    claudeTmp,
    now: later,
    openPaths: [join(live, 'tasks', 'open.output')],
  });

  assert.deepEqual(targets.sort(), [ended, join(live, 'tasks', 'old.output')].sort());
});

test('a git checkout in the Claude temp dir goes whole or not at all', () => {
  const claudeTmp = tempDir('tmp-sweep-checkout-');
  const scratchpad = join(claudeTmp, 'claude-1000', 'project', 'session', 'scratchpad');
  const live = join(scratchpad, 'live-copy');
  const ended = join(scratchpad, 'ended-copy');
  for (const repo of [live, ended]) {
    mkdirSync(join(repo, '.git'), { recursive: true });
    mkdirSync(join(repo, 'libs', 'core'), { recursive: true });
    writeFileSync(join(repo, 'libs', 'core', 'index.ts'), '');
    for (const path of [
      join(repo, 'libs', 'core', 'index.ts'),
      join(repo, 'libs', 'core'),
      join(repo, 'libs'),
      join(repo, '.git'),
      repo,
    ])
      old(path);
  }
  writeFileSync(join(live, 'edited.ts'), '');
  freshAtLater(join(live, 'edited.ts'));

  const targets = sweepTargets({ tmpRoot: tempDir('tmp-sweep-empty-'), claudeTmp, now: later, openPaths: [] });

  assert.deepEqual(targets, [ended]);
});

test('a copy that keeps its source times is fresh, since copying sets ctime', () => {
  const claudeTmp = tempDir('tmp-sweep-copy-');
  const source = tempDir('tmp-sweep-source-');
  mkdirSync(join(source, 'pages', 'home'), { recursive: true });
  writeFileSync(join(source, 'pages', 'home', 'direction.component.ts'), '');
  writeFileSync(join(source, 'merged.json'), '{}');
  for (const path of [join(source, 'pages', 'home', 'direction.component.ts'), join(source, 'merged.json')]) old(path);
  for (const path of [join(source, 'pages', 'home'), join(source, 'pages'), source]) old(path);
  const scratchpad = join(claudeTmp, 'claude-1000', 'session', 'scratchpad');
  mkdirSync(scratchpad, { recursive: true });
  execFileSync('cp', ['-a', source, join(scratchpad, 'copy')]);

  const targets = sweepTargets({ tmpRoot: tempDir('tmp-sweep-empty-'), claudeTmp, now, openPaths: [] });

  assert.deepEqual(targets, []);
});

test('the units run the sweep hourly with the given node', () => {
  const files = unitFiles({ node: '/n/node', script: '/r/tmp-sweep.mjs' });

  assert.match(files['ethlete-tmp-sweep.service'], /^ExecStart=\/n\/node \/r\/tmp-sweep\.mjs$/m);
  assert.match(files['ethlete-tmp-sweep.timer'], /^OnCalendar=hourly$/m);
  assert.match(files['ethlete-tmp-sweep.timer'], /^WantedBy=timers\.target$/m);
});

test('a run temp dir links the shared caches and goes away after the run unless a process still uses it', () => {
  const root = realpathSync(tempDir('run-tmp-spec-'));
  const dir = runTmpDir(root);
  assert.ok(isSweptTmpName(dir.slice(root.length + 1)));
  assert.ok(lstatSync(join(dir, 'jest_rs')).isSymbolicLink());
  writeFileSync(join(dir, 'jest_rs', 'cache-entry'), 'kept');
  mkdirSync(join(dir, 'tmp-123-run-output'));

  assert.equal(removeRunTmp(dir, [join(dir, 'tmp-123-run-output')]), false);
  assert.ok(existsSync(dir));
  assert.equal(removeRunTmp(dir, []), true);
  assert.equal(existsSync(dir), false);
  assert.ok(existsSync(join(root, 'jest_rs', 'cache-entry')));
  assert.equal(
    readdirSync(root).some((name) => name.startsWith('heavy-run-')),
    false,
  );
});

test('without /proc a folder a live process works in stays, and nothing goes when the open paths are unknown', async () => {
  const dir = realpathSync(tempDir('tmp-sweep-noproc-'));
  const noProc = join(dir, 'no-proc');
  const used = join(dir, 'used');
  mkdirSync(used);
  const fakeLsof = (name, openPath) => {
    const script = join(dir, name);
    writeFileSync(script, `#!/bin/sh\necho 'n${openPath}'\n`, { mode: 0o755 });
    return script;
  };
  const hasLsof = !spawnSync('lsof', ['-v']).error;
  const child = spawn(process.execPath, ['-e', 'console.log(); setTimeout(() => {}, 60000)'], { cwd: used });
  try {
    await new Promise((resolve) => child.stdout.once('data', resolve));
    assert.equal(removeRunTmp(used, openPathsOf(noProc, fakeLsof('lsof-naming-used', used))), false);
    if (hasLsof) assert.equal(removeRunTmp(used, openPathsOf(noProc)), false);
    assert.equal(removeRunTmp(used, openPathsOf(noProc, join(dir, 'no-lsof'))), false);
    assert.ok(existsSync(used));
  } finally {
    child.kill();
    await new Promise((resolve) => child.once('close', resolve));
  }
  const lsofAfterExit = hasLsof ? 'lsof' : fakeLsof('lsof-naming-other', join(dir, 'other'));
  assert.equal(removeRunTmp(used, openPathsOf(noProc, lsofAfterExit)), true);
});
