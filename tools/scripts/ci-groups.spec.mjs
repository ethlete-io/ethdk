import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  forcedGroups,
  GROUPS,
  githubOutput,
  lastGreenBases,
  planGroups,
  readWorkflowDependencies,
  retryingTransient,
  rootManifestRule,
  selectGroups,
  usableBase,
  workflowHelperGroups as mapWorkflowHelperGroups,
} from './ci-groups.mjs';
import { git, tempGitRepo } from './git-test-env.mjs';

const roots = {
  core: 'libs/core',
  components: 'libs/components',
  cli: 'libs/cli',
  studio: 'libs/studio',
  'eslint-plugin': 'libs/eslint-plugin',
  'ethlete-studio': 'apps/ethlete-studio',
  'timetrack-app': 'apps/timetrack',
  timetrack: 'libs/timetrack',
};
const dependencies = {
  components: ['core'],
  cli: ['eslint-plugin', 'studio'],
  studio: ['cli', 'components', 'eslint-plugin'],
  'ethlete-studio': ['cli', 'components', 'core'],
  'timetrack-app': ['timetrack', 'core', 'components'],
};

const select = (changedFiles, affected, force) => selectGroups({ changedFiles, affected, roots, dependencies, force });
const summary = (selection) =>
  Object.fromEntries(Object.entries(selection).map(([group, { run, projects }]) => [group, run ? projects : null]));
const workflowHelperGroups = (workflows) =>
  mapWorkflowHelperGroups(workflows, readWorkflowDependencies(fileURLToPath(new URL('../..', import.meta.url))));

test('a Timetrack-only change runs only the Timetrack group', () => {
  const selection = select(['apps/timetrack/src/main.ts', '.changeset/tt.md'], ['timetrack-app']);

  assert.deepEqual(summary(selection), { sdk: null, studio: null, timetrack: ['timetrack-app'] });
});

test('a Studio-only change runs only the Studio group', () => {
  const selection = select(['apps/ethlete-studio/src/app.ts'], ['ethlete-studio']);

  assert.deepEqual(summary(selection), { sdk: null, studio: ['ethlete-studio'], timetrack: null });
});

test('a lib both apps import runs every group through the affected graph', () => {
  const selection = select(
    ['libs/core/src/index.ts'],
    ['core', 'components', 'cli', 'ethlete-studio', 'timetrack-app'],
  );

  assert.deepEqual(summary(selection), {
    sdk: ['cli', 'components', 'core'],
    studio: ['ethlete-studio'],
    timetrack: ['timetrack-app'],
  });
});

test('a design tool change runs the design and cli checks in the Studio group, not the SDK group', () => {
  const selection = select(['libs/studio/src/lib/design/server.ts'], ['cli', 'ethlete-studio', 'studio']);

  assert.deepEqual(summary(selection), { sdk: null, studio: ['cli', 'ethlete-studio', 'studio'], timetrack: null });
});

test('a cli change next to a design tool change keeps cli and design in the SDK group', () => {
  const selection = select(
    ['libs/studio/src/lib/design/server.ts', 'libs/cli/src/lib/update/plan.ts'],
    ['cli', 'ethlete-studio', 'studio'],
  );

  assert.deepEqual(summary(selection), { sdk: ['cli', 'studio'], studio: ['ethlete-studio'], timetrack: null });
});

test('a design tool change next to a change in a design dependency keeps cli and design in the SDK group', () => {
  const selection = select(
    ['libs/studio/src/lib/design/server.ts', 'libs/eslint-plugin/src/index.ts'],
    ['cli', 'eslint-plugin', 'ethlete-studio', 'studio'],
  );

  assert.deepEqual(summary(selection).sdk, ['cli', 'eslint-plugin', 'studio']);
});

test('plans and changesets alone run nothing', () => {
  assert.deepEqual(summary(select(['plans/QUEUE.md', '.changeset/a.md'], [])), {
    sdk: null,
    studio: null,
    timetrack: null,
  });
});

test('a file no project owns runs the SDK repo checks without projects', () => {
  assert.deepEqual(summary(select(['tools/scripts/heavy.mjs'], [])), { sdk: [], studio: null, timetrack: null });
});

test('Studio design data runs the Studio group', () => {
  assert.deepEqual(summary(select(['.ethlete/design/config.json'], [])), {
    sdk: null,
    studio: ['ethlete-studio'],
    timetrack: null,
  });
});

test('a change to the app workflows runs both app groups in full', () => {
  assert.deepEqual(summary(select(['.github/workflows/ci-apps.yml'], [])), {
    sdk: null,
    studio: ['ethlete-studio'],
    timetrack: ['timetrack', 'timetrack-app'],
  });
});

test('a change to the CEF action runs only the app groups, other actions run everything', () => {
  assert.equal(select(['.github/actions/cef/action.yml'], []).sdk.run, false);
  assert.deepEqual(summary(select(['.github/actions/setup/action.yml'], [])).sdk, [
    'cli',
    'components',
    'core',
    'eslint-plugin',
    'studio',
  ]);
});

test('a forced group runs all its projects, for an app with a pending release', () => {
  assert.deepEqual(summary(select([], [], ['timetrack'])), {
    sdk: null,
    studio: null,
    timetrack: ['timetrack', 'timetrack-app'],
  });
});

test('writes one run flag and one project list per group', () => {
  assert.equal(
    githubOutput(select(['apps/timetrack/src/main.ts'], ['timetrack-app'])),
    'sdk=false\nsdk_projects=\nstudio=false\nstudio_projects=\ntimetrack=true\ntimetrack_projects=timetrack-app\nbase=\n',
  );
});

test('writes the verified base for the jobs that diff from it', () => {
  assert.match(githubOutput(select([], []), 'abc123'), /\nbase=abc123\n$/);
});

test('a Studio-only push still skips SDK when there is a usable base but no green workflow', () => {
  const force = forcedGroups({ noBase: false, noPreviousBuild: true, force: [] });
  const selection = select(
    ['apps/ethlete-studio/src/app.ts', 'libs/studio/src/design.ts', '.ethlete/design/state.json'],
    ['ethlete-studio', 'studio', 'cli'],
    force,
  );

  assert.deepEqual(summary(selection), { sdk: null, studio: ['cli', 'ethlete-studio', 'studio'], timetrack: null });
});

test('a missing base forces every group', () => {
  assert.deepEqual(forcedGroups({ noBase: true, force: [] }), GROUPS);
});

test('each group uses its own green run, even when other groups failed in that run', async () => {
  const runs = [
    { id: 46290513733, head_sha: 'addf6c2a37067cae285ad610490cc811856c271a' },
    { id: 46284109183, head_sha: '8b226bd9443e7f1f8d9a6c78c6a9e2bdc333321b' },
    { id: 46221956127, head_sha: 'be4e0b2348' },
    { id: 46220815059, head_sha: '1bdbfa7deb' },
  ];
  const jobs = {
    46290513733: [
      { conclusion: 'success', name: 'ci-apps / Studio checks' },
      { conclusion: 'success', name: 'ci-apps / Timetrack checks' },
      { conclusion: 'failure', name: 'ci-apps / Studio verified' },
      { conclusion: 'success', name: 'ci-apps / Timetrack verified' },
      { conclusion: 'failure', name: 'ci / Verified' },
    ],
    46284109183: [
      { conclusion: 'success', name: 'ci-apps / Timetrack checks' },
      { conclusion: 'success', name: 'ci-apps / Timetrack verified' },
      { conclusion: 'success', name: 'ci / Verified' },
      { conclusion: 'success', name: 'ci-apps / Studio checks' },
      { conclusion: 'failure', name: 'ci-apps / Studio verified' },
    ],
    46221956127: [
      { conclusion: 'success', name: 'ci-apps / Timetrack verified' },
      { conclusion: 'success', name: 'ci-apps / Studio checks' },
      { conclusion: 'skipped', name: 'ci-apps / Timetrack checks' },
      { conclusion: 'failure', name: 'ci-apps / Studio verified' },
    ],
    46220815059: [
      { conclusion: 'success', name: 'ci-apps / Studio checks' },
      { conclusion: 'success', name: 'ci-apps / Timetrack verified' },
      { conclusion: 'skipped', name: 'ci-apps / Timetrack checks' },
      { conclusion: 'success', name: 'ci-apps / Studio verified' },
    ],
  };
  const bases = await lastGreenBases({ runs, jobsFor: ({ id }) => jobs[id], canDiff: () => true });
  assert.deepEqual(bases, { sdk: runs[1].head_sha, studio: runs[3].head_sha, timetrack: runs[0].head_sha });

  const changes = {
    [bases.sdk]: { changedFiles: ['apps/ethlete-studio/src/app.ts'], affected: ['ethlete-studio'] },
    [bases.studio]: {
      changedFiles: ['libs/core/src/core.ts', 'apps/timetrack/src/main.ts', 'apps/ethlete-studio/src/app.ts'],
      affected: ['core', 'ethlete-studio', 'timetrack-app'],
    },
    [bases.timetrack]: { changedFiles: ['apps/ethlete-studio/src/app.ts'], affected: ['ethlete-studio'] },
  };
  const selection = planGroups({
    workspace: { roots, dependencies },
    changesFor: (base) => changes[base],
    bases,
    fallback: '',
    force: [],
  });
  assert.deepEqual(summary(selection), { sdk: null, studio: ['ethlete-studio'], timetrack: null });
});

test('a design tool change is tested when the sdk and studio bases place it in each other group', () => {
  const sdkBase = 'e853ba1b39139686daa0087eddf9bae1cb396533';
  const studioBase = 'd75ac79f293d0d487c3e49228d50862edd555d2f';
  const studioChange = ['libs/studio/design/web/frame.ts', 'libs/studio/src/lib/design/frame-fill.spec.ts'];
  const changes = {
    [sdkBase]: { changedFiles: studioChange, affected: ['ethlete-studio', 'studio'] },
    [studioBase]: {
      changedFiles: ['libs/components/src/lib/stream/stream-player-slot.ts', ...studioChange],
      affected: ['components', 'ethlete-studio', 'studio', 'timetrack-app'],
    },
  };
  const selection = planGroups({
    workspace: { roots, dependencies },
    changesFor: (base) => changes[base],
    bases: { sdk: sdkBase, studio: studioBase, timetrack: sdkBase },
    fallback: '',
    force: [],
  });
  assert.deepEqual(summary(selection), { sdk: null, studio: ['ethlete-studio', 'studio'], timetrack: null });
});

test('a base outside the history of HEAD is not usable', () => {
  const dir = tempGitRepo('ci-groups-');
  try {
    const tree = git(dir, 'hash-object', '-w', '-t', 'tree', '/dev/null');
    const root = git(dir, 'commit-tree', tree, '-m', 'root');
    const head = git(dir, 'commit-tree', tree, '-p', root, '-m', 'head');
    const unrelated = git(dir, 'commit-tree', tree, '-m', 'unrelated');

    assert.equal(usableBase(root, head, dir), true);
    assert.equal(usableBase(unrelated, head, dir), false);
    assert.equal(usableBase('1234567890123456789012345678901234567890', head, dir), false);
    assert.equal(usableBase('0000000000000000000000000000000000000000', head, dir), false);
    assert.equal(usableBase('', head, dir), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const manifest = (scripts, extra = {}) => ({ name: 'source', scripts, ...extra });

test('a root studio: script change runs the Studio group with its app', () => {
  const rootManifests = { base: manifest({ 'studio:e2e': 'a' }), head: manifest({ 'studio:e2e': 'b' }) };

  assert.deepEqual(
    summary(selectGroups({ changedFiles: ['package.json'], affected: [], roots, dependencies, rootManifests })),
    { sdk: null, studio: ['ethlete-studio'], timetrack: null },
  );
});

test('root script changes map by prefix, other manifest changes keep the SDK group', () => {
  assert.deepEqual(rootManifestRule(manifest({}), manifest({ 'timetrack:build': 'x' })), {
    groups: ['timetrack'],
    projects: ['timetrack-app'],
  });
  assert.deepEqual(rootManifestRule(manifest({ lint: 'a' }), manifest({ lint: 'b' })).groups, ['sdk']);
  assert.deepEqual(rootManifestRule(manifest({}), manifest({}, { devDependencies: { nx: '1' } })).groups, ['sdk']);
});

test('a shared CI helper runs every group whose workflows call it, in full', () => {
  const workflows = Object.fromEntries(
    ['ci.yml', 'ci-apps.yml', 'release-apps.yml'].map((name) => [
      name,
      readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8'),
    ]),
  );
  const helperGroups = workflowHelperGroups(workflows);

  assert.deepEqual(helperGroups['tools/scripts/ci-apt-retry.sh'].sort(), ['sdk', 'studio', 'timetrack']);
  assert.deepEqual(helperGroups['tools/scripts/verify-webkit-design-events.mjs'], ['studio']);
  assert.deepEqual(
    summary(
      selectGroups({
        changedFiles: ['tools/scripts/ci-apt-retry.sh'],
        affected: [],
        roots,
        dependencies,
        helperGroups,
      }),
    ),
    {
      sdk: ['cli', 'components', 'core', 'eslint-plugin', 'studio'],
      studio: ['ethlete-studio'],
      timetrack: ['timetrack', 'timetrack-app'],
    },
  );
});

test('a composite action and its helpers run the group of the job that uses it', () => {
  const action = '.github/actions/example/action.yml';
  const helperGroups = mapWorkflowHelperGroups(
    {
      'ci-apps.yml': `jobs:
  studio-checks:
    steps:
      - uses: './.github/actions/example' # local composite
  timetrack-checks:
    steps:
      - uses: actions/checkout@v4
`,
    },
    { actions: { [action]: 'runs:\n  using: composite\n  steps:\n    - run: bash tools/scripts/example.sh' } },
  );

  assert.deepEqual(helperGroups, { [action]: ['studio'], 'tools/scripts/example.sh': ['studio'] });
  assert.deepEqual(summary(selectGroups({ changedFiles: [action], affected: [], roots, dependencies, helperGroups })), {
    sdk: null,
    studio: ['ethlete-studio'],
    timetrack: null,
  });
});

test('nested helpers inherit every calling group through sibling and repo paths', () => {
  const helperGroups = mapWorkflowHelperGroups(
    {
      'ci.yml': 'jobs:\n  checks:\n    steps:\n      - run: bash tools/scripts/outer.sh',
      'ci-apps.yml': 'jobs:\n  timetrack-checks:\n    steps:\n      - run: bash tools/scripts/middle.sh',
    },
    {
      scripts: {
        'tools/scripts/outer.sh': 'bash "$script_dir/middle.sh"',
        'tools/scripts/middle.sh': 'bash tools/scripts/inner.sh',
      },
    },
  );

  assert.deepEqual(helperGroups, {
    'tools/scripts/outer.sh': ['sdk'],
    'tools/scripts/middle.sh': ['sdk', 'timetrack'],
    'tools/scripts/inner.sh': ['sdk', 'timetrack'],
  });
});

test('a GitHub 5xx or a network error is tried again, a 4xx and the last answer are not', async () => {
  const answers = (...list) => {
    const calls = [];
    const request = async () => {
      const next = list[calls.push(1) - 1];
      if (next instanceof Error) throw next;
      return { status: next, body: null };
    };
    return { calls, request };
  };
  const now = (resolve) => resolve();

  const flaky = answers(502, new Error('socket hang up'), 200);
  assert.equal((await retryingTransient(flaky.request, { wait: now })).status, 200);
  assert.equal(flaky.calls.length, 3);

  const missing = answers(404);
  assert.equal((await retryingTransient(missing.request, { wait: now })).status, 404);
  assert.equal(missing.calls.length, 1);

  const down = answers(502, 502, 503);
  assert.equal((await retryingTransient(down.request, { wait: now })).status, 503);

  await assert.rejects(retryingTransient(answers(502, 502, new Error('reset')).request, { wait: now }), /reset/);
});

const jobsUrl = 'https://api.github.test/repos/ethlete/sdk/actions/runs/123/jobs?per_page=100';

const runWithJobsResponse = (respond) => {
  // The push suite runs this spec in a commit export with no .git; canDiff needs a checkout to resolve HEAD.
  const cwd = process.env['ETHLETE_REPO_ROOT'] ?? fileURLToPath(new URL('../..', import.meta.url));
  const script = fileURLToPath(new URL('./ci-groups.mjs', import.meta.url));
  return spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
        import childProcess from 'node:child_process';
        import { writeFileSync } from 'node:fs';
        import { syncBuiltinESMExports } from 'node:module';

        const { execFileSync } = childProcess;
        childProcess.execFileSync = (command, args, options) => {
          if (command === 'yarn' && args[1] === 'graph') {
            writeFileSync(args[2].slice('--file='.length), JSON.stringify({ graph: { nodes: {}, dependencies: {} } }));
          } else {
            return execFileSync(command, args, options);
          }
        };
        syncBuiltinESMExports();
        globalThis.setTimeout = setImmediate;
        globalThis.fetch = async (url) => url === ${JSON.stringify(jobsUrl)}
          ? (${respond.toString()})()
          : Response.json({ workflow_runs: [{ id: 123, run_number: 1, head_sha: 'HEAD' }] });
        await import(${JSON.stringify(new URL('./ci-groups.mjs', import.meta.url).href)});
      `,
      script,
    ],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_API_URL: 'https://api.github.test',
        GITHUB_EVENT_NAME: 'push',
        GITHUB_REF_NAME: 'next',
        GITHUB_REPOSITORY: 'ethlete/sdk',
        GITHUB_RUN_NUMBER: '2',
        GITHUB_TOKEN: '',
      },
    },
  );
};

test('a GitHub jobs endpoint returning 502 falls back to default groups', () => {
  const run = runWithJobsResponse(() => new Response(null, { status: 502 }));

  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr.trim(), `ci-groups: history read failed (502 ${jobsUrl}), using default groups`);
  for (const group of GROUPS) assert.match(run.stdout, new RegExp(`^${group} \\(base unavailable\\): runs`, 'm'));
});

test('a GitHub jobs request with an exhausted network error falls back to default groups', () => {
  const run = runWithJobsResponse(() => {
    throw new TypeError('fetch failed');
  });

  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr.trim(), `ci-groups: history read failed (network error ${jobsUrl}), using default groups`);
});

test('a GitHub jobs auth error or a history processing error still fails selection', () => {
  const unauthorized = runWithJobsResponse(() => new Response(null, { status: 401 }));
  assert.equal(unauthorized.status, 1);
  assert.match(unauthorized.stderr, /GitHub API returned HTTP 401/);

  const malformed = runWithJobsResponse(() => new Response('invalid JSON'));
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /SyntaxError/);
});
