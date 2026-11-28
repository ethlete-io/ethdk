import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { gitSpawn } from './git-test-env.mjs';
import { pushNext as realPushNext, suiteStampPath } from './push-next.mjs';
import { claimSlot, readSlot, releasedLine, SLOT_REF, SLOT_TTL_MS } from './push-slot.mjs';

const pushNext = (options) => realPushNext({ ciRuns: () => [], ...options });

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

const capturedRuns = (conclusion) => [
  {
    conclusion: '',
    databaseId: 46149853621,
    headSha: 'a0fa553fc8a46ad3deb69d6add91dea4d0ef89a2',
    status: 'in_progress',
    url: 'https://github.com/ethlete-io/ethdk/actions/runs/46149853621',
    workflowName: 'CI (Perf)',
  },
  {
    conclusion,
    databaseId: 46147178612,
    headSha: 'dfe75953ddc84f64f5b47eab459d9ddaba8e6493',
    status: 'completed',
    url: 'https://github.com/ethlete-io/ethdk/actions/runs/46147178612',
    workflowName: 'CI (Next)',
  },
];

test('a completed CI run of origin/next that is not success refuses the push; success pushes', (t) => {
  const { origin, mac, sha } = setup(t);
  const lines = [];

  for (const conclusion of ['failure', 'cancelled', 'neutral']) {
    const code = pushNext({
      cwd: mac,
      suite: () => 0,
      holder: 'mac',
      log: (l) => lines.push(l),
      ciRuns: () => capturedRuns(conclusion).filter((r) => r.workflowName === 'CI (Next)'),
    });
    assert.equal(code, 1, conclusion);
    assert.notEqual(originRef(origin, 'refs/heads/next'), sha);
  }
  assert.match(lines.at(-1), /run 46147178612 .* ended neutral \(https:\/\/github\.com\/.*46147178612\)/);

  const code = pushNext({
    cwd: mac,
    suite: () => 0,
    holder: 'mac',
    log: () => undefined,
    ciRuns: () => capturedRuns('success').filter((r) => r.workflowName === 'CI (Next)'),
  });
  assert.equal(code, 0);
  assert.equal(originRef(origin, 'refs/heads/next'), sha);
});

const ciRun = (overrides) => ({
  conclusion: '',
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

test('no CI (Next) run for the sha passes', (t) => {
  assert.equal(gated(t, { ciRuns: () => [] }).pushed, true);
});

test('of several runs for the sha the newest decides', (t) => {
  const old = ciRun({ databaseId: 1, status: 'completed', conclusion: 'failure' });
  const fresh = ciRun({ databaseId: 2, status: 'completed', conclusion: 'success' });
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
      ciRuns: () => [finished ? ciRun({ status: 'completed', conclusion }) : ciRun({ status: 'in_progress' })],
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

test('--fixes-red passes only over the exact completed red run and logs it', (t) => {
  const red = ciRun({ status: 'completed', conclusion: 'failure' });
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

test('--fixes-red does not pass an unfinished or unreadable run; a green run passes unchanged', (t) => {
  for (const status of ['queued', 'in_progress']) {
    const { code, pushed, lines } = gated(t, { ciRuns: () => [ciRun({ status })], fixesRed: '46149853627' });
    assert.equal(code, 1, status);
    assert.equal(pushed, false);
    assert.match(lines.at(-1), new RegExp(`run 46149853627 .* is ${status}`));
  }
  const unreadable = gated(t, { ciRuns: () => undefined, fixesRed: '46149853627' });
  assert.equal(unreadable.code, 1);
  assert.equal(unreadable.pushed, false);

  const green = gated(t, {
    ciRuns: () => [ciRun({ status: 'completed', conclusion: 'success' })],
    fixesRed: '46149853627',
  });
  assert.equal(green.pushed, true);
  assert.equal(
    green.lines.some((l) => l.includes('--fixes-red')),
    false,
  );
  assert.equal(gated(t, { ciRuns: () => [], fixesRed: '46149853627' }).pushed, true);
});
