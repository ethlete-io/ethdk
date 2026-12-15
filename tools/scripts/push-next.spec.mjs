import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gitSpawn } from './git-test-env.mjs';
import { defaultWatch, pushNext as realPushNext, suiteStampPath } from './push-next.mjs';
import { claimSlot, readSlot, releasedLine, SLOT_REF, SLOT_TTL_MS } from './push-slot.mjs';

const pushNext = (options) =>
  realPushNext({
    ciRuns: () => [],
    ciAttempt: ({ run }) => run.attempt,
    ...options,
  });

const completedAttempt = (conclusion) => ({
  status: 'completed',
  number: 1,
  redJobs: conclusion === 'success' ? [] : [{ name: 'Repo checks', conclusion }],
});

for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete process.env[key];
process.env['ETHLETE_MIRROR_DIR'] = join(tmpdir(), 'push-next-no-mirror');

const run = (cwd, ...args) => {
  const result = gitSpawn(args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

const writeVerdict = (mirror, sha, status) =>
  writeFileSync(join(mirror, `${sha}.json`), JSON.stringify({ sha, status }));

const setup = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'push-next-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = join(dir, 'origin.git');
  run(dir, 'init', '-q', '--bare', '-b', 'next', origin);
  const seed = join(dir, 'seed');
  run(dir, 'init', '-q', '-b', 'next', seed);
  run(seed, '-c', 'user.name=seed', '-c', 'user.email=seed@localhost', 'commit', '-q', '--allow-empty', '-m', 'seed');
  run(seed, 'push', '-q', origin, 'next');
  const mac = join(dir, 'mac');
  run(dir, 'clone', '-q', origin, mac);
  run(mac, 'config', 'user.name', 'mac');
  run(mac, 'config', 'user.email', 'mac@localhost');
  run(mac, 'commit', '-q', '--allow-empty', '-m', 'work');
  const sha = run(mac, 'rev-parse', 'HEAD');
  const mirror = join(dir, 'mirror');
  mkdirSync(mirror);
  process.env['ETHLETE_MIRROR_DIR'] = mirror;
  writeVerdict(mirror, sha, 'green');
  return { origin, mac, sha, mirror };
};

const originRef = (origin, ref) => run(origin, 'for-each-ref', '--format=%(objectname)', ref);

test('a push reaches next and releases the slot', (t) => {
  const { origin, mac, sha } = setup(t);
  assert.equal(claimSlot({ cwd: mac, holder: 'mac', sha }).ok, true);
  assert.notEqual(originRef(origin, SLOT_REF), '');

  const code = pushNext({ cwd: mac, suite: () => 0, holder: 'mac', log: () => undefined });

  assert.equal(code, 0);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
  assert.equal(originRef(origin, SLOT_REF), '');
});

test('a failed push keeps the slot and exits non-zero', (t) => {
  const { origin, mac, sha } = setup(t);
  claimSlot({ cwd: mac, holder: 'mac', sha });
  run(origin, 'config', 'receive.denyNonFastForwards', 'true');
  run(mac, 'remote', 'set-url', '--push', 'origin', join(origin, 'missing'));

  const code = pushNext({ cwd: mac, suite: () => 0, holder: 'mac', log: () => undefined });

  assert.notEqual(code, 0);
  assert.notEqual(originRef(origin, SLOT_REF), '');
});

test('a held slot on a sha that next already contains does not block a claim and says so', async (t) => {
  const { mac, sha } = setup(t);
  claimSlot({ cwd: mac, holder: 'linux', sha });
  run(mac, 'push', '-q', 'origin', 'next');
  const lines = [];

  const claim = claimSlot({ cwd: mac, holder: 'mac', sha, log: (l) => lines.push(l) });

  assert.equal(claim.ok, true);
  assert.deepEqual(lines, [releasedLine({ holder: 'linux', sha })]);
  assert.equal(readSlot({ cwd: mac }).slot.holder, 'mac');
});

test('--dry-run names the sha and pushes nothing', (t) => {
  const { origin, mac, sha } = setup(t);
  claimSlot({ cwd: mac, holder: 'mac', sha });
  const lines = [];

  const code = pushNext({ cwd: mac, holder: 'mac', dryRun: true, log: (l) => lines.push(l) });

  assert.equal(code, 0);
  assert.notEqual(originRef(origin, 'refs/heads/next'), sha);
  assert.notEqual(originRef(origin, SLOT_REF), '');
  assert.deepEqual(lines, [`push-next: --dry-run, would push ${sha.slice(0, 12)} to origin next`]);
});

test('a push names each uncommitted design record file with its age', (t) => {
  const { mac } = setup(t);
  const ready = join(mac, '.ethlete/design/studio/ready.json');
  mkdirSync(dirname(ready), { recursive: true });
  writeFileSync(ready, '{}\n');
  writeFileSync(join(mac, '.ethlete/design/studio/other.json'), '{}\n');
  const lines = [];

  pushNext({ cwd: mac, dryRun: true, log: (l) => lines.push(l) });

  assert.equal(lines.filter((l) => l.includes('is uncommitted')).length, 1);
  assert.match(lines[0], /\.ethlete\/design\/studio\/ready\.json is uncommitted, last written 0 min ago/);
});

// Tom's decision: a red mirror verdict blocks `yarn push` for that commit only, nothing is reverted.
test('a commit the mirror judged red is refused; a green, error or unjudged one pushes', (t) => {
  const { origin, mac, sha, mirror } = setup(t);
  writeVerdict(mirror, sha, 'red');
  const lines = [];

  assert.equal(pushNext({ cwd: mac, suite: () => 0, holder: 'mac', mirror, log: (l) => lines.push(l) }), 1);
  assert.notEqual(originRef(origin, 'refs/heads/next'), sha);
  assert.match(lines[0], /judged [0-9a-f]{12} red/);

  run(mac, 'commit', '-q', '--allow-empty', '-m', 'fix');
  const fix = run(mac, 'rev-parse', 'HEAD');
  assert.equal(pushNext({ cwd: mac, suite: () => 0, holder: 'mac', mirror, log: () => undefined }), 0);
  assert.equal(originRef(origin, 'refs/heads/next'), fix);

  for (const status of ['green', 'error']) {
    run(mac, 'commit', '-q', '--allow-empty', '-m', status);
    const head = run(mac, 'rev-parse', 'HEAD');
    writeVerdict(mirror, head, status);
    assert.equal(pushNext({ cwd: mac, suite: () => 0, holder: 'mac', mirror, log: () => undefined }), 0);
    assert.equal(originRef(origin, 'refs/heads/next'), head);
  }
});

test('a push of a commit without a green mirror verdict says so', (t) => {
  const { mac, sha, mirror } = setup(t);
  rmSync(join(mirror, `${sha}.json`));
  const linesOf = () => {
    const lines = [];
    pushNext({ cwd: mac, holder: 'mac', mirror, dryRun: true, log: (l) => lines.push(l) });
    return lines.filter((line) => line.includes('mirror'));
  };

  assert.deepEqual(linesOf(), [
    `push-next: the mirror has no verdict for ${sha.slice(0, 12)}; only the pre-push suite checks it.`,
  ]);
  writeVerdict(mirror, sha, 'error');
  assert.match(linesOf()[0], /the mirror has an error verdict for [0-9a-f]{12}/);
  writeVerdict(mirror, sha, 'green');
  assert.deepEqual(linesOf(), []);
});

test('an expired slot of another holder is taken and released without a warning', (t) => {
  const { origin, mac, sha, mirror } = setup(t);
  claimSlot({ cwd: mac, holder: 'linux', sha, now: Date.now() - 2 * SLOT_TTL_MS, log: () => undefined });
  const lines = [];

  const code = pushNext({ cwd: mac, suite: () => 0, holder: 'mac', mirror, log: (l) => lines.push(l) });

  assert.equal(code, 0);
  assert.deepEqual(lines, ['push slot released']);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
  assert.equal(originRef(origin, SLOT_REF), '');
});

test('a live slot of another holder blocks the push and stays', (t) => {
  const { origin, mac, sha, mirror } = setup(t);
  claimSlot({ cwd: mac, holder: 'linux', sha, log: () => undefined });
  const slot = originRef(origin, SLOT_REF);
  const lines = [];

  const code = pushNext({ cwd: mac, suite: () => 0, holder: 'mac', mirror, log: (l) => lines.push(l) });

  assert.equal(code, 1);
  assert.notEqual(originRef(origin, 'refs/heads/next'), sha);
  assert.equal(originRef(origin, SLOT_REF), slot);
  assert.match(lines[0], /push slot held by linux/);
});

test('the suite runs before git push and a verdict is stamped for the sha', (t) => {
  const { mac, sha } = setup(t);
  const order = [];
  const code = pushNext({
    cwd: mac,
    holder: 'mac',
    log: () => undefined,
    suite: ({ sha: ran }) => {
      order.push(`suite ${ran}`);
      assert.equal(existsSync(suiteStampPath(mac)), false);
      return 0;
    },
  });

  assert.equal(code, 0);
  assert.deepEqual(order, [`suite ${sha}`]);
  assert.equal(readFileSync(suiteStampPath(mac), 'utf8').trim(), sha);
});

test('a failing suite stops the push and records no verdict', (t) => {
  const { origin, mac } = setup(t);
  const code = pushNext({ cwd: mac, holder: 'mac', log: () => undefined, suite: () => 3 });

  assert.equal(code, 3);
  assert.notEqual(originRef(origin, 'refs/heads/next'), run(mac, 'rev-parse', 'HEAD'));
  assert.equal(existsSync(suiteStampPath(mac)), false);
});

const ciRunsWithOutcome = (conclusion) => [
  {
    databaseId: 46149853621,
    headSha: 'a0fa553fc8a46ad3deb69d6add91dea4d0ef89a2',
    status: 'in_progress',
    url: 'https://github.com/ethlete-io/ethdk/actions/runs/46149853621',
    workflowName: 'CI (Perf)',
  },
  {
    attempt: completedAttempt(conclusion),
    databaseId: 46147178612,
    headSha: 'dfe75953ddc84f64f5b47eab459d9ddaba8e6493',
    status: 'completed',
    url: 'https://github.com/ethlete-io/ethdk/actions/runs/46147178612',
    workflowName: 'CI (Next)',
  },
];

test('red jobs on origin/next refuse the push and green jobs allow it', (t) => {
  const { origin, mac, sha } = setup(t);
  const lines = [];

  for (const conclusion of ['failure', 'cancelled', 'neutral']) {
    const code = pushNext({
      cwd: mac,
      suite: () => 0,
      holder: 'mac',
      log: (l) => lines.push(l),
      ciRuns: () => ciRunsWithOutcome(conclusion).filter((r) => r.workflowName === 'CI (Next)'),
    });
    assert.equal(code, 1, conclusion);
    assert.notEqual(originRef(origin, 'refs/heads/next'), sha);
  }
  assert.match(
    lines.at(-1),
    /run 46147178612 .* has red jobs in attempt 1 \(https:\/\/github\.com\/.*46147178612\): Repo checks \(neutral\)/,
  );

  const code = pushNext({
    cwd: mac,
    suite: () => 0,
    holder: 'mac',
    log: () => undefined,
    ciRuns: () => ciRunsWithOutcome('success').filter((r) => r.workflowName === 'CI (Next)'),
  });
  assert.equal(code, 0);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
});

const ciRun = (overrides) => ({
  databaseId: 46149853627,
  headSha: 'a0fa553fc8a46ad3deb69d6add91dea4d0ef89a2',
  status: 'queued',
  url: 'https://github.com/ethlete-io/ethdk/actions/runs/46149853627',
  workflowName: 'CI (Next)',
  ...overrides,
});

const gated = (t, options) => {
  const { origin, mac, sha } = setup(t);
  const lines = [];
  const code = pushNext({ cwd: mac, suite: () => 0, holder: 'mac', log: (l) => lines.push(l), ...options });
  return { code, lines, pushed: originRef(origin, 'refs/heads/next') === sha };
};

const replayCi = (t, id, attempt) => {
  const { origin, mac, mirror } = setup(t);
  const fixture = JSON.parse(readFileSync(new URL(`./fixtures/push-next/${id}.json`, import.meta.url), 'utf8'));
  const run = fixture.attempts.find((run) => run.run_attempt === attempt);
  const summary = attempt === fixture.run.run_attempt ? fixture.run : run;
  const jobs = id === 46685339373 && attempt === 1 ? fixture.firstAttemptJobs : fixture.jobs;
  const responses = {
    list: [
      {
        databaseId: id,
        headSha: originRef(origin, 'refs/heads/next'),
        status: summary.status,
        conclusion: summary.conclusion,
        url: summary.html_url,
        workflowName: summary.name,
      },
    ],
    [`actions/runs/${id}`]: summary,
    [`actions/runs/${id}/attempts/${attempt}/jobs?per_page=100`]: jobs,
    'check-runs/142925176215/annotations?per_page=100': fixture.annotations,
  };
  const bin = join(dirname(mac), 'bin');
  mkdirSync(bin);
  for (const [endpoint, response] of Object.entries(responses)) {
    if (!response) continue;
    const file = join(bin, `${endpoint}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(response));
  }
  writeFileSync(
    join(bin, 'gh'),
    `#!/bin/sh
bin=$(dirname "$0")
case "$1" in
  run) key=list ;;
  api) key=$(printf '%s' "$2" | cut -d / -f 4-) ;;
  *) exit 1 ;;
esac
cat "$bin/$key.json"
`,
    { mode: 0o755 },
  );
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  t.after(() => {
    process.env.PATH = path;
  });

  const lines = [];
  const code = realPushNext({ cwd: mac, mirror, dryRun: true, log: (line) => lines.push(line) });
  return { code, output: lines.join('\n') };
};

test('46685339373 passes with green jobs in attempt 3', (t) => {
  const { code, output } = replayCi(t, 46685339373, 3);
  assert.equal(code, 0, output);
});

test('46721372173 passes when only the WebKit runner abort is red', (t) => {
  const { code, output } = replayCi(t, 46721372173, 2);
  assert.equal(code, 0, output);
});

test('46685339373 with failing Studio jobs in attempt 1 is blocked', (t) => {
  const { code, output } = replayCi(t, 46685339373, 1);
  assert.equal(code, 1, output);
  assert.match(output, /run 46685339373 .* attempt 1 .*Studio e2e \(3\/10\) \(failure\)/);
});

test('a queued or in_progress CI run refuses the push and names run and url', (t) => {
  for (const status of ['queued', 'in_progress', 'waiting']) {
    const { code, lines, pushed } = gated(t, { ciRuns: () => [ciRun({ status })] });
    assert.equal(code, 1, status);
    assert.equal(pushed, false);
    assert.match(lines.at(-1), new RegExp(`run 46149853627 .* is ${status} \\(https://github\\.com/.*46149853627\\)`));
  }
});

test('an unreadable gh or git ls-remote refuses the push', (t) => {
  const { code, lines, pushed } = gated(t, { ciRuns: () => undefined });
  assert.equal(code, 1);
  assert.equal(pushed, false);
  assert.match(lines.at(-1), /could not be read/);
});

test('--fixes-red does not pass when the newest attempt cannot be read', (t) => {
  const { code, lines, pushed } = gated(t, {
    ciRuns: () => [ciRun({ status: 'completed' })],
    fixesRed: '46149853627',
  });
  assert.equal(code, 1);
  assert.equal(pushed, false);
  assert.match(lines.at(-1), /jobs of the newest attempt could not be read/);
});

test('no CI (Next) run for the sha passes', (t) => {
  assert.equal(gated(t, { ciRuns: () => [] }).pushed, true);
});

test('of several runs for the sha the newest decides', (t) => {
  const old = ciRun({ databaseId: 1, status: 'completed', attempt: completedAttempt('failure') });
  const fresh = ciRun({ databaseId: 2, status: 'completed', attempt: completedAttempt('success') });
  assert.equal(gated(t, { ciRuns: () => [old, fresh] }).pushed, true);
  assert.equal(gated(t, { ciRuns: () => [fresh, old, { ...old, databaseId: 3 }] }).code, 1);
});

test('--wait watches the unfinished run, then applies the verdict', (t) => {
  for (const [conclusion, pushed] of [
    ['success', true],
    ['failure', false],
  ]) {
    const watched = [];
    let finished = false;
    const result = gated(t, {
      wait: true,
      ciRuns: () => [
        finished
          ? ciRun({ status: 'completed', attempt: completedAttempt(conclusion) })
          : ciRun({ status: 'in_progress' }),
      ],
      watch: ({ id }) => {
        watched.push(id);
        finished = true;
      },
    });
    assert.deepEqual(watched, [46149853627]);
    assert.equal(result.pushed, pushed, conclusion);
    assert.equal(result.code, pushed ? 0 : 1);
  }
});

test('--wait watches a rerun that starts while it waits, then pushes', (t) => {
  const states = [
    ciRun({ status: 'in_progress' }),
    ciRun({ status: 'completed', attempt: { status: 'in_progress', number: 2, redJobs: [] } }),
    ciRun({ status: 'completed', attempt: { ...completedAttempt('success'), number: 2 } }),
  ];
  let step = 0;
  const watched = [];
  const result = gated(t, {
    wait: true,
    ciRuns: () => [states[step]],
    watch: ({ id }) => {
      watched.push(id);
      step++;
    },
  });
  assert.deepEqual(watched, [46149853627, 46149853627]);
  assert.equal(result.pushed, true);
});

test('--fixes-red passes only over the exact completed red run and logs it', (t) => {
  const red = ciRun({ status: 'completed', attempt: completedAttempt('failure') });
  const match = gated(t, { ciRuns: () => [red], fixesRed: '46149853627' });
  assert.equal(match.code, 0);
  assert.equal(match.pushed, true);
  assert.ok(
    match.lines.includes(
      'push-next: pushing over red CI (Next) run 46149853627 (https://github.com/ethlete-io/ethdk/actions/runs/46149853627) via --fixes-red',
    ),
  );

  const mismatch = gated(t, { ciRuns: () => [red], fixesRed: '1' });
  assert.equal(mismatch.code, 1);
  assert.equal(mismatch.pushed, false);
  assert.match(mismatch.lines.at(-1), /--fixes-red 1 does not match the newest run 46149853627/);

  const plain = gated(t, { ciRuns: () => [red] });
  assert.equal(plain.code, 1);
  assert.match(plain.lines.at(-1), /if this push fixes it: --fixes-red 46149853627/);
});

test('--fixes-red passes over a running run that already has a red job', (t) => {
  const running = (id) =>
    gated(t, {
      ciRuns: () => [
        ciRun({
          status: 'in_progress',
          attempt: { status: 'in_progress', number: 1, redJobs: [{ name: 'Repo checks', conclusion: 'failure' }] },
        }),
      ],
      fixesRed: id,
    });
  const passed = running('46149853627');
  assert.equal(passed.code, 0);
  assert.equal(passed.pushed, true);
  assert.match(passed.lines.join('\n'), /pushing over red .* via --fixes-red/);

  const other = running('1');
  assert.equal(other.code, 1);
  assert.equal(other.pushed, false);
  assert.match(other.lines.at(-1), /is in_progress/);
});

test('--fixes-red does not pass an unfinished run without a red job, or an unreadable run; a green run passes unchanged', (t) => {
  for (const status of ['queued', 'in_progress']) {
    for (const attempt of [undefined, { status, number: 1, redJobs: [] }]) {
      const { code, pushed, lines } = gated(t, {
        ciRuns: () => [ciRun({ status, attempt })],
        fixesRed: '46149853627',
      });
      assert.equal(code, 1, status);
      assert.equal(pushed, false);
      assert.match(lines.at(-1), new RegExp(`run 46149853627 .* is ${status}`));
    }
  }
  const unreadable = gated(t, { ciRuns: () => undefined, fixesRed: '46149853627' });
  assert.equal(unreadable.code, 1);
  assert.equal(unreadable.pushed, false);

  const green = gated(t, {
    ciRuns: () => [ciRun({ status: 'completed', attempt: completedAttempt('success') })],
    fixesRed: '46149853627',
  });
  assert.equal(green.pushed, true);
  assert.equal(
    green.lines.some((l) => l.includes('--fixes-red')),
    false,
  );
  assert.equal(gated(t, { ciRuns: () => [], fixesRed: '46149853627' }).pushed, true);
});

const redRun = (...names) =>
  ciRun({
    status: 'completed',
    attempt: { status: 'completed', number: 1, redJobs: names.map((name) => ({ name, conclusion: 'failure' })) },
  });

const run47527798476 = () =>
  redRun('ci-apps / Studio e2e (6/15)', 'ci-apps / Studio verified', 'ci-apps / Apps verified', 'All verified');

test('--hotfix passes over red Studio jobs when the range leaves Studio alone, and logs the reason', (t) => {
  const passed = gated(t, {
    ciRuns: () => [run47527798476()],
    hotfix: 'B1197 scroll-top live in fifagg',
    changedPaths: () => ['libs/core/src/lib/router.ts', '.changeset/b1197.md'],
  });
  assert.equal(passed.code, 0);
  assert.equal(passed.pushed, true);
  assert.ok(
    passed.lines.includes(
      'push-next: hotfix over red CI (Next) run 46149853627 (https://github.com/ethlete-io/ethdk/actions/runs/46149853627), red Studio jobs untouched: B1197 scroll-top live in fifagg',
    ),
  );
});

test('--hotfix is refused when the range touches the area of a red job', (t) => {
  for (const path of ['apps/ethlete-studio/src/main.ts', 'libs/studio/src/bin.ts', '.ethlete/design/config.json']) {
    const refused = gated(t, {
      ciRuns: () => [run47527798476()],
      hotfix: 'live defect',
      changedPaths: () => ['libs/core/a.ts', path],
    });
    assert.equal(refused.code, 1, path);
    assert.equal(refused.pushed, false);
    assert.match(refused.lines.at(-1), new RegExp(`touches ${path.replace(/\./g, '\\.')}, which the red jobs`));
  }
  const timetrack = gated(t, {
    ciRuns: () => [redRun('ci-apps / Timetrack e2e')],
    hotfix: 'live defect',
    changedPaths: () => ['apps/ethlete-studio/src/main.ts'],
  });
  assert.equal(timetrack.pushed, true);
});

test('--hotfix is refused over a red SDK job, only summary jobs, an unfinished run or unreadable paths', (t) => {
  const sdk = gated(t, {
    ciRuns: () => [redRun('ci / Unit tests', 'ci-apps / Studio e2e (6/15)', 'All verified')],
    hotfix: 'live defect',
    changedPaths: () => [],
  });
  assert.equal(sdk.pushed, false);
  assert.match(sdk.lines.at(-1), /also has ci \/ Unit tests red/);

  const summary = gated(t, { ciRuns: () => [redRun('All verified')], hotfix: 'x', changedPaths: () => [] });
  assert.equal(summary.pushed, false);
  assert.match(summary.lines.at(-1), /only summary jobs red/);

  const running = gated(t, {
    ciRuns: () => [
      ciRun({
        status: 'in_progress',
        attempt: {
          status: 'in_progress',
          number: 1,
          redJobs: [{ name: 'ci-apps / Studio e2e (6/15)', conclusion: 'failure' }],
        },
      }),
    ],
    hotfix: 'x',
    changedPaths: () => [],
  });
  assert.equal(running.pushed, false);
  assert.match(running.lines.at(-1), /is in_progress/);

  const unreadable = gated(t, { ciRuns: () => [run47527798476()], hotfix: 'x', changedPaths: () => undefined });
  assert.equal(unreadable.pushed, false);
  assert.match(unreadable.lines.at(-1), /paths of the pushed range could not be read/);
});

test('--hotfix reads the pushed range from git', (t) => {
  const { origin, mac, mirror } = setup(t);
  mkdirSync(join(mac, 'libs/studio'), { recursive: true });
  writeFileSync(join(mac, 'libs/studio/x.ts'), '');
  run(mac, 'add', 'libs/studio/x.ts');
  run(mac, 'commit', '-q', '-m', 'studio');
  const sha = run(mac, 'rev-parse', 'HEAD');
  writeVerdict(mirror, sha, 'green');
  const lines = [];
  const code = pushNext({
    cwd: mac,
    suite: () => 0,
    holder: 'mac',
    log: (l) => lines.push(l),
    ciRuns: () => [run47527798476()],
    hotfix: 'x',
  });
  assert.equal(code, 1);
  assert.equal(originRef(origin, 'refs/heads/next') === sha, false);
  assert.match(lines.at(-1), /touches libs\/studio\/x\.ts/);
});

test('--sha pushes a gated ancestor of HEAD while later commits stay local', (t) => {
  const { origin, mac, sha, mirror } = setup(t);
  run(mac, 'commit', '-q', '--allow-empty', '-m', 'later');
  const head = run(mac, 'rev-parse', 'HEAD');
  writeVerdict(mirror, head, 'green');
  const suited = [];

  const code = pushNext({
    cwd: mac,
    holder: 'mac',
    log: () => undefined,
    rev: sha,
    suite: ({ sha: gated }) => {
      suited.push(gated);
      return 0;
    },
  });

  assert.equal(code, 0);
  assert.deepEqual(suited, [sha]);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
  assert.equal(readFileSync(suiteStampPath(mac), 'utf8').trim(), sha);
});

test('--sha is refused for a sha that is not an ancestor of HEAD or does not descend from origin next', (t) => {
  const { origin, mac, sha } = setup(t);
  const seed = run(mac, 'rev-parse', `${sha}~1`);
  run(mac, 'checkout', '-q', '--detach', seed);
  run(mac, 'commit', '-q', '--allow-empty', '-m', 'side');
  const side = run(mac, 'rev-parse', 'HEAD');
  run(mac, 'checkout', '-q', '-B', 'next', sha);
  const lines = [];
  const options = { cwd: mac, holder: 'mac', suite: () => 0, log: (l) => lines.push(l) };

  assert.equal(pushNext({ ...options, rev: side }), 1);
  assert.match(lines.at(-1), /not an ancestor of HEAD/);

  run(mac, 'push', '-q', 'origin', `${sha}:next`);
  run(mac, 'fetch', '-q', 'origin');
  run(mac, 'commit', '-q', '--allow-empty', '-m', 'after');
  assert.equal(pushNext({ ...options, rev: seed }), 1);
  assert.match(lines.at(-1), /does not descend from origin\/next/);
  assert.equal(pushNext({ ...options, rev: 'nonexistent' }), 1);
  assert.match(lines.at(-1), /is not a commit/);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
});

test('the default CI watch polls GitHub once a minute, not every 3 seconds', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'push-next-watch-'));
  const argsFile = join(dir, 'args');
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\nprintf '%s\\n' "$@" > '${argsFile}'\n`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  t.after(() => {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  });

  assert.equal(defaultWatch({ cwd: dir, id: 42 }), 0);
  assert.deepEqual(readFileSync(argsFile, 'utf8').trim().split('\n'), [
    'run',
    'watch',
    '42',
    '--exit-status',
    '--interval',
    '60',
  ]);
});

const fakeGh = (t, script) => {
  const dir = mkdtempSync(join(tmpdir(), 'push-next-gh-'));
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${dir}:${path}`;
  t.after(() => {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
};

test('a rate-limited gh read waits for the reset, then reads and passes', (t) => {
  const now = 1_800_000_000_000;
  const reset = now / 1000 + 100;
  const dir = fakeGh(
    t,
    `if [ "$1" = api ] && [ "$2" = rate_limit ]; then echo '{"resources":{"core":{"remaining":0,"reset":${reset}}}}'; exit 0; fi
if [ ! -e "$(dirname "$0")/seen" ]; then : > "$(dirname "$0")/seen"; echo 'gh: HTTP 403: API rate limit exceeded for user ID 1.' >&2; exit 1; fi
echo '[]'`,
  );
  const sleeps = [];

  const { code, lines } = gated(t, {
    ciRuns: undefined,
    ciAttempt: undefined,
    sleep: (ms) => sleeps.push(ms),
    now: () => now,
  });

  assert.equal(code, 0);
  assert.deepEqual(sleeps, [110_000]);
  assert.equal(lines.filter((line) => line.startsWith('GitHub rate limit: waiting until ')).length, 1);
  assert.ok(existsSync(join(dir, 'seen')));
});

test('a rate limit that never lifts gives up with the unreadable refusal after an hour of waiting', (t) => {
  fakeGh(
    t,
    `if [ "$1" = api ] && [ "$2" = rate_limit ]; then echo '{"resources":{"core":{"remaining":4000,"reset":1}}}'; exit 0; fi
echo 'gh: HTTP 403: You have exceeded a secondary rate limit.' >&2; exit 1`,
  );
  const sleeps = [];

  const { code, lines, pushed } = gated(t, {
    ciRuns: undefined,
    ciAttempt: undefined,
    sleep: (ms) => sleeps.push(ms),
    now: () => 1_800_000_000_000,
  });

  assert.equal(code, 1);
  assert.equal(pushed, false);
  assert.deepEqual(sleeps.slice(0, 5), [60_000, 120_000, 240_000, 300_000, 300_000]);
  assert.ok(sleeps.reduce((a, b) => a + b, 0) <= 60 * 60_000);
  assert.match(lines.at(-1), /could not be read/);
});

test('a gh failure that is no rate limit refuses at once without waiting', (t) => {
  fakeGh(t, `echo 'gh: HTTP 403: Resource not accessible by integration' >&2; exit 1`);
  const sleeps = [];

  const { code, lines } = gated(t, {
    ciRuns: undefined,
    ciAttempt: undefined,
    sleep: (ms) => sleeps.push(ms),
  });

  assert.equal(code, 1);
  assert.deepEqual(sleeps, []);
  assert.match(lines.at(-1), /could not be read/);
});
