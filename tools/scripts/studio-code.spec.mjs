import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  APP_SOURCES,
  AREAS,
  areaState,
  cliCopyPlan,
  dirtyCliNoteOf,
  cliBuildMarkOf,
  ensureAppCopy,
  ensureCliCopy,
  pushStateOf,
  uncommittedOf,
  WORKING_CLI_CACHE,
  workingTreeCliCopy,
} from './studio-code.mjs';
import { gitSpawn } from './git-test-env.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);

test('dirty design sources names the build commit and the command that runs the working copy', () => {
  const note = dirtyCliNoteOf({ sha: B, dirty: true, args: ['check', '--product', 'sdk'] });

  assert.match(note, /built from bbbbbbbbb; design sources have uncommitted changes/);
  assert.match(note, /yarn et:design --working-tree check --product sdk$/);
});

test('the build mark names the commit, and +dirty when design sources differ from it', () => {
  assert.equal(cliBuildMarkOf({ sha: B, dirty: false }), 'bbbbbbbbb');
  assert.equal(cliBuildMarkOf({ sha: B, dirty: true }), 'bbbbbbbbb+dirty');
});

test('clean design sources prints no note', () => {
  assert.equal(dirtyCliNoteOf({ sha: B, dirty: false, args: ['check'] }), null);
});

test('dirty design sources builds the last commit when the kept copy is older', () => {
  assert.deepEqual(cliCopyPlan({ latest: B, dirty: true, copies: [A, C], distMatches: true }), {
    action: 'build',
    sha: B,
  });
});

// A restart without a CLI copy builds it from the committed code only.
test('dirty design sources without any copy builds the committed state', () => {
  assert.deepEqual(cliCopyPlan({ latest: B, dirty: true, copies: [], distMatches: true }), {
    action: 'build',
    sha: B,
  });
});

// Dirty design sources keeps the copy of the last commit.
test('dirty design sources keeps the copy of the last commit', () => {
  assert.deepEqual(cliCopyPlan({ latest: B, dirty: true, copies: [A, B], distMatches: true }), {
    action: 'use',
    sha: B,
  });
});

test('clean design sources take the build when it matches the commit', () => {
  assert.deepEqual(cliCopyPlan({ latest: B, dirty: false, copies: [A], distMatches: true }), {
    action: 'copy',
    sha: B,
  });
});

test('clean design sources whose build does not match builds the commit', () => {
  assert.deepEqual(cliCopyPlan({ latest: B, dirty: false, copies: [A], distMatches: false }), {
    action: 'build',
    sha: B,
  });
});

const quiet = () => undefined;

const git = (cwd, ...args) => {
  const result = gitSpawn(args, { cwd, encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);

  return result.stdout.trim();
};

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });

const canConnect = (port) =>
  new Promise((resolve) => {
    const client = connect(port, '127.0.0.1');

    client.on('connect', () => {
      client.destroy();
      resolve(true);
    });
    client.on('error', () => resolve(false));
  });

const waitForPort = async (port) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await canConnect(port)) return true;

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  return false;
};

const fakeBuild = (root, tree) => {
  const dir = join(tree, 'dist/libs/studio/src');

  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'bin.js'),
    `require('node:net').createServer().listen(Number(process.argv[2]), '127.0.0.1');\n`,
  );
};

test('dirty design sources with a copy without a pinned commit still serves the last commit', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));
  let server;

  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'spec@example.com');
    git(root, 'config', 'user.name', 'spec');
    mkdirSync(join(root, 'libs/studio'), { recursive: true });
    writeFileSync(join(root, 'libs/studio/file.txt'), 'one\n');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'init');

    const latest = git(root, 'rev-parse', 'HEAD');
    const unpinned = join(root, 'tmp/studio-cli', latest);

    mkdirSync(join(unpinned, 'src'), { recursive: true });
    writeFileSync(join(unpinned, 'src/bin.js'), 'throw new Error("stale copy");\n');
    writeFileSync(join(root, 'libs/studio/file.txt'), 'two\n');

    const copy = ensureCliCopy(root, { log: quiet, build: fakeBuild });

    assert.equal(copy.sha, latest);
    assert.equal(copy.dirty, true);
    assert.ok(existsSync(join(unpinned, 'pinned-commit')));

    const port = await freePort();

    server = spawn(process.execPath, [copy.entry, String(port)], { stdio: 'ignore' });

    assert.equal(await waitForPort(port), true);
  } finally {
    server?.kill();
    gitSpawn(['worktree', 'prune'], { cwd: root });
    rmSync(root, { recursive: true, force: true });
  }
});

test('clean design sources without dist/libs/studio builds the last commit', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'spec@example.com');
    git(root, 'config', 'user.name', 'spec');
    mkdirSync(join(root, 'libs/studio'), { recursive: true });
    writeFileSync(join(root, 'libs/studio/file.txt'), 'one\n');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'init');

    const copy = ensureCliCopy(root, { log: quiet, build: fakeBuild });

    assert.equal(copy.sha, git(root, 'rev-parse', 'HEAD'));
    assert.equal(copy.dirty, false);
    assert.ok(existsSync(copy.entry));
  } finally {
    gitSpawn(['worktree', 'prune'], { cwd: root });
    rmSync(root, { recursive: true, force: true });
  }
});

const copyingBuild = (root, output) => {
  mkdirSync(join(output, 'src'), { recursive: true });
  writeFileSync(join(output, 'src/bin.js'), readFileSync(join(root, 'libs/studio/file.txt'), 'utf8'));
};

test('the working-tree copy builds the uncommitted design sources into its own scratch dist, marked dirty', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'spec@example.com');
    git(root, 'config', 'user.name', 'spec');
    mkdirSync(join(root, 'libs/studio'), { recursive: true });
    writeFileSync(join(root, 'libs/studio/file.txt'), 'committed\n');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'init');
    writeFileSync(join(root, 'libs/studio/file.txt'), 'uncommitted\n');

    const copy = workingTreeCliCopy(root, { log: quiet, build: copyingBuild, id: 'spec' });
    const sha = git(root, 'rev-parse', 'HEAD');

    assert.equal(copy.dir, join(root, WORKING_CLI_CACHE, 'spec'));
    assert.equal(copy.entry, join(copy.dir, 'src/bin.js'));
    assert.equal(readFileSync(copy.entry, 'utf8'), 'uncommitted\n');
    assert.equal(copy.mark, `${sha.slice(0, 9)}+dirty`);
    assert.equal(existsSync(join(root, 'dist')), false);
    assert.equal(existsSync(join(root, 'tmp/studio-cli')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('with build null, a copy that needs a build is null and nothing is built', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'spec@example.com');
    git(root, 'config', 'user.name', 'spec');
    mkdirSync(join(root, 'libs/studio'), { recursive: true });
    writeFileSync(join(root, 'libs/studio/file.txt'), 'one\n');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'init');

    assert.equal(ensureCliCopy(root, { log: quiet, build: null }), null);
    assert.equal(existsSync(join(root, 'tmp/studio-cli', git(root, 'rev-parse', 'HEAD'))), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the frontend area is the path list the app copy is built from', () => {
  assert.equal(AREAS.frontend, APP_SOURCES);
});

test('a commit to a lib the app imports moves the frontend, a host commit does not', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));
  const commit = (path, text) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
    git(root, 'add', '.');
    git(root, 'commit', '-qm', path);

    return git(root, 'rev-parse', 'HEAD');
  };

  try {
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'spec@example.com');
    git(root, 'config', 'user.name', 'spec');

    commit('apps/ethlete-studio/src/main.ts', 'one\n');

    const lib = commit('libs/core/index.ts', 'one\n');

    commit('apps/ethlete-studio/src-tauri/main.rs', 'one\n');

    assert.equal(areaState(root).frontend.latest, lib);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the push state comes from the built CLI and is null without one', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  try {
    assert.equal(pushStateOf(root), null);

    const module = join(root, 'dist/libs/studio/src/lib/design');
    mkdirSync(module, { recursive: true });
    writeFileSync(
      join(module, 'push-status.js'),
      `exports.pushStatusOf = (checkout) => ({ base: 'origin/next', unpushed: 4, oldestAt: 'x', oldestAgeHours: 2.5, ci: 'red', ciUrl: null, ciAt: null });`,
    );

    assert.deepEqual(pushStateOf(root), { unpushed: 4, oldestAgeHours: 2.5 });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the uncommitted lines come from the built CLI and are empty without one', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  try {
    assert.deepEqual(uncommittedOf(root), []);

    const module = join(root, 'dist/libs/studio/src/lib/design');
    mkdirSync(module, { recursive: true });
    writeFileSync(
      join(module, 'uncommitted-state.js'),
      `exports.uncommittedLinesOf = (checkout) => ['SKETCH UNTRACKED studio a.b: x'];`,
    );

    assert.deepEqual(uncommittedOf(root), ['SKETCH UNTRACKED studio a.b: x']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const phaseSpecRepo = () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-code-spec-'));

  git(root, 'init', '-q');
  git(root, 'config', 'user.email', 'spec@example.com');
  git(root, 'config', 'user.name', 'spec');
  mkdirSync(join(root, 'libs/studio'), { recursive: true });
  writeFileSync(join(root, 'libs/studio/file.txt'), 'one\n');
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'init');

  return root;
};

for (const lib of ['cli-core', 'studio']) {
  test(`a ${lib}-only commit invalidates the pinned CLI copy`, (t) => {
    const root = phaseSpecRepo();
    t.after(() => rmSync(root, { recursive: true, force: true }));

    const source = join('libs', lib, 'src', 'file.ts');
    const build = (_root, tree) => {
      const output = join(tree, 'dist/libs/studio/src');
      mkdirSync(output, { recursive: true });
      writeFileSync(join(output, 'bin.js'), readFileSync(join(tree, source)));
    };

    mkdirSync(join(root, source, '..'), { recursive: true });
    writeFileSync(join(root, source), 'before\n');
    git(root, 'add', source);
    git(root, 'commit', '--amend', '--no-edit');
    const first = ensureCliCopy(root, { log: quiet, build });
    assert.equal(readFileSync(first.entry, 'utf8'), 'before\n');

    writeFileSync(join(root, source), 'after\n');
    git(root, 'commit', '-qm', `${lib} change`, '--', source);
    const refreshed = ensureCliCopy(root, { log: quiet, build });

    assert.equal(readFileSync(refreshed.entry, 'utf8'), 'after\n');
    assert.equal(refreshed.sha, git(root, 'rev-parse', 'HEAD'));

    writeFileSync(join(root, source), 'uncommitted\n');
    const dirty = ensureCliCopy(root, { log: quiet, build });

    assert.deepEqual(dirty, { ...refreshed, dirty: true });
    assert.equal(readFileSync(dirty.entry, 'utf8'), 'after\n');
  });
}

test('a libs/cli-only commit keeps the pinned design copy', (t) => {
  const root = phaseSpecRepo();
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const first = ensureCliCopy(root, { log: quiet, build: fakeBuild });

  mkdirSync(join(root, 'libs/cli/src'), { recursive: true });
  writeFileSync(join(root, 'libs/cli/src/file.ts'), 'cli\n');
  git(root, 'add', 'libs/cli');
  git(root, 'commit', '-qm', 'cli change');

  assert.deepEqual(ensureCliCopy(root, { log: quiet, build: null }), first);
});

test('a CLI build logs the cli-build phase before the build runs, a kept copy logs none', () => {
  const root = phaseSpecRepo();

  try {
    const lines = [];
    const order = [];
    const build = (...args) => {
      order.push(lines.at(-1));
      fakeBuild(...args);
    };

    ensureCliCopy(root, { log: (line) => lines.push(line), build });

    assert.ok(lines.includes('phase: cli-build'));
    assert.equal(order[0], 'phase: cli-build');

    const again = [];

    ensureCliCopy(root, { log: (line) => again.push(line), build });

    assert.equal(
      again.some((line) => line.startsWith('phase:')),
      false,
    );
  } finally {
    gitSpawn(['worktree', 'prune'], { cwd: root });
    rmSync(root, { recursive: true, force: true });
  }
});

test('an app build logs the app-build phase, an existing app copy logs none', () => {
  const root = phaseSpecRepo();

  try {
    const sources = AREAS.frontend[0];

    mkdirSync(join(root, sources), { recursive: true });
    writeFileSync(join(root, sources, 'file.txt'), 'one\n');
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'app');

    const build = (_root, tree) => {
      mkdirSync(join(tree, 'dist/apps/ethlete-studio/browser'), { recursive: true });
      writeFileSync(join(tree, 'dist/apps/ethlete-studio/browser/index.html'), '');
    };
    const lines = [];

    ensureAppCopy(root, { log: (line) => lines.push(line), build });

    assert.ok(lines.includes('phase: app-build'));
    assert.equal(lines.includes('phase: cli-build'), false);

    const again = [];

    ensureAppCopy(root, { log: (line) => again.push(line), build });

    assert.equal(
      again.some((line) => line.startsWith('phase:')),
      false,
    );
  } finally {
    gitSpawn(['worktree', 'prune'], { cwd: root });
    rmSync(root, { recursive: true, force: true });
  }
});

// Studio renders through the CEF runtime on every platform, so the runtime is a plain dependency.
test('the CEF runtime is a dependency of every platform', () => {
  const cargo = readFileSync(new URL('../../apps/ethlete-studio/src-tauri/Cargo.toml', import.meta.url), 'utf8');
  const common = cargo.split(/^\[target\./m)[0];

  assert.match(common, /^tauri-runtime-cef = /m);
});
