#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mirrorDir } from './next-mirror.mjs';
import { claimSlot, heldLine, releaseSlot } from './push-slot.mjs';

const DESIGN_RECORD = /^\.ethlete\/design\/[^/]+\/(ready|merged)\.json$/;

/** One line per uncommitted design record file (`ready.json`, `merged.json`) with the age of its last write. */
export const uncommittedDesignRecordLines = ({ cwd, now = Date.now() }) =>
  spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', '.ethlete/design'], {
    cwd,
    encoding: 'utf8',
  })
    .stdout.split('\n')
    .map((line) => line.slice(3))
    .filter((path) => DESIGN_RECORD.test(path))
    .map((path) => {
      const minutes = Math.floor((now - statSync(join(cwd, path)).mtimeMs) / 60_000);

      return `push-next: ${path} is uncommitted, last written ${minutes} min ago; commit it before a merge refuses it.`;
    });

/** The mirror verdict of `sha` (`green`, `red`, `error`), undefined when the mirror has not judged it. */
export const mirrorStatus = (sha, dir = mirrorDir()) => {
  const file = join(dir, `${sha}.json`);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')).status;
  } catch {
    return undefined;
  }
};

const defaultSuite = ({ cwd, sha, remote, branch }) => {
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const remoteHead = git('rev-parse', '--verify', '-q', `refs/remotes/${remote}/${branch}`);
  const base = remoteHead.status === 0 ? remoteHead.stdout.trim() : git('merge-base', sha, 'origin/main').stdout.trim();
  return spawnSync(
    process.execPath,
    [join(cwd, 'tools/scripts/push-suite.mjs'), '--only', 'lint,tools,coverage', `${base}..${sha}`],
    { cwd, stdio: 'inherit' },
  ).status;
};

const CI_WORKFLOW = 'CI (Next)';
const MAX_WATCHES = 10;
const RUNNER_NOT_ACQUIRED = 'The job was not acquired by Runner';

const RATE_LIMIT = /rate limit/i;
const RATE_LIMIT_RESET_MARGIN_MS = 10_000;
const SECONDARY_BACKOFF_MS = [60_000, 120_000, 240_000, 300_000];
const RATE_LIMIT_GIVE_UP_MS = 60 * 60_000;

const blockingSleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** How long to wait after a rate-limit failure: until the core bucket resets, or a growing backoff for a secondary limit. */
const rateLimitDelayMs = ({ cwd, now, attempt }) => {
  const read = spawnSync('gh', ['api', 'rate_limit'], { cwd, encoding: 'utf8' });
  let core;
  try {
    core = read.status === 0 ? JSON.parse(read.stdout)?.resources?.core : undefined;
  } catch {
    core = undefined;
  }
  if (core?.remaining === 0 && Number.isFinite(core.reset))
    return Math.max(0, core.reset * 1000 - now()) + RATE_LIMIT_RESET_MARGIN_MS;
  return SECONDARY_BACKOFF_MS[Math.min(attempt, SECONDARY_BACKOFF_MS.length - 1)];
};

const ghJson = (cwd, args, { sleep = blockingSleep, now = Date.now, log = console.error } = {}) => {
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    const result = spawnSync('gh', args, { cwd, encoding: 'utf8' });
    if (result.status === 0) {
      try {
        return JSON.parse(result.stdout);
      } catch {
        return undefined;
      }
    }
    if (!RATE_LIMIT.test(`${result.stderr}${result.stdout}`)) return undefined;
    const delay = rateLimitDelayMs({ cwd, now, attempt });
    if (waited + delay > RATE_LIMIT_GIVE_UP_MS) return undefined;
    log(`GitHub rate limit: waiting until ${new Date(now() + delay).toLocaleTimeString()}`);
    sleep(delay);
    waited += delay;
  }
};

/** The CI (Next) runs of the head `remote/branch` points to, as `gh run list` reports them; undefined when they cannot be read. */
const defaultCiRuns = ({ cwd, remote, branch, gh }) => {
  const head = spawnSync('git', ['ls-remote', remote, `refs/heads/${branch}`], { cwd, encoding: 'utf8' });
  const headSha = head.status === 0 ? head.stdout.split(/\s/)[0] : '';
  if (!headSha) return undefined;
  const runs = ghJson(
    cwd,
    ['run', 'list', '-b', branch, '-L', '20', '--json', 'databaseId,status,headSha,workflowName,url'],
    gh,
  );
  return Array.isArray(runs)
    ? runs.filter((run) => run.headSha === headSha && run.workflowName === CI_WORKFLOW)
    : undefined;
};

const defaultCiAttempt = ({ cwd, run, partial = false, gh }) => {
  const repo = 'repos/{owner}/{repo}';
  const endpoint = `${repo}/actions/runs/${run.databaseId}`;
  const details = ghJson(cwd, ['api', endpoint], gh);
  if (!details?.status || !Number.isInteger(details.run_attempt) || details.run_attempt < 1) return undefined;
  const { status, run_attempt: number } = details;
  if (status !== 'completed' && !partial) return { status, number };

  const pages = ghJson(cwd, ['api', `${endpoint}/attempts/${number}/jobs?per_page=100`, '--paginate', '--slurp'], gh);
  if (!Array.isArray(pages) || !pages.every((page) => Array.isArray(page?.jobs))) return undefined;
  let jobs = pages.flatMap((page) => page.jobs);
  if (partial) jobs = jobs.filter((job) => job.status === 'completed');
  else if (!jobs.length || jobs.length !== pages[0].total_count || jobs.some((job) => job.status !== 'completed'))
    return undefined;

  const redJobs = [];
  for (const job of jobs) {
    if (job.conclusion === 'success' || job.conclusion === 'skipped') continue;
    if (job.conclusion === 'cancelled' && job.runner_id === 0) {
      const annotations = ghJson(
        cwd,
        ['api', `${repo}/check-runs/${job.id}/annotations?per_page=100`, '--paginate', '--slurp'],
        gh,
      );
      if (!Array.isArray(annotations) || !annotations.every(Array.isArray)) return undefined;
      if (annotations.flat().some((annotation) => annotation.message?.startsWith(RUNNER_NOT_ACQUIRED))) continue;
    }
    redJobs.push(job);
  }
  return { status, number, redJobs };
};

/** The newest (highest databaseId) of `runs`, undefined when there is none. */
const newestRun = (runs) => runs.reduce((a, b) => (!a || b.databaseId > a.databaseId ? b : a), undefined);

const HOTFIX_AREAS = [
  { name: 'Studio', job: /studio|webkit design/i, paths: ['apps/ethlete-studio/', 'libs/studio/', '.ethlete/design/'] },
  { name: 'Timetrack', job: /timetrack/i, paths: ['apps/timetrack/', 'libs/timetrack/'] },
];

const SUMMARY_JOB = /(^|\/ )(Apps|All) verified$/;

const hotfixVerdict = ({ redJobs, changedPaths, hotfix, run }) => {
  const outside = redJobs.filter(
    (job) => !SUMMARY_JOB.test(job.name) && !HOTFIX_AREAS.some((area) => area.job.test(job.name)),
  );
  if (outside.length)
    return {
      ok: false,
      message: `--hotfix passes only over red Studio or Timetrack jobs; ${CI_WORKFLOW} run ${run.databaseId} (${run.url}) also has ${outside.map((job) => job.name).join(', ')} red; nothing pushed.`,
    };
  if (!changedPaths)
    return { ok: false, message: '--hotfix: the paths of the pushed range could not be read; nothing pushed.' };
  const areas = HOTFIX_AREAS.filter((area) => redJobs.some((job) => area.job.test(job.name)));
  if (!areas.length)
    return {
      ok: false,
      message: `--hotfix: ${CI_WORKFLOW} run ${run.databaseId} (${run.url}) has only summary jobs red; nothing pushed.`,
    };
  const touched = changedPaths.filter((path) => areas.some((area) => area.paths.some((p) => path.startsWith(p))));
  if (touched.length)
    return {
      ok: false,
      message: `--hotfix: the pushed range touches ${touched.join(', ')}, which the red jobs of ${CI_WORKFLOW} run ${run.databaseId} check; nothing pushed.`,
    };
  return {
    ok: true,
    notice: `hotfix over red ${CI_WORKFLOW} run ${run.databaseId} (${run.url}), red ${areas.map((area) => area.name).join(' and ')} jobs untouched: ${hotfix}`,
  };
};

const defaultChangedPaths = ({ cwd, sha, remote, branch }) => {
  const result = spawnSync('git', ['diff', '--name-only', `refs/remotes/${remote}/${branch}`, sha], {
    cwd,
    encoding: 'utf8',
  });
  return result.status === 0 ? result.stdout.split('\n').filter(Boolean) : undefined;
};

const WATCH_INTERVAL_SECONDS = 60;

export const defaultWatch = ({ cwd, id }) =>
  spawnSync('gh', ['run', 'watch', String(id), '--exit-status', '--interval', String(WATCH_INTERVAL_SECONDS)], {
    cwd,
    stdio: 'ignore',
  }).status;

/**
 * Judges the newest CI run of the pushed head: `{ ok: true }` when its latest attempt has no red jobs or no run exists,
 * otherwise `{ ok: false, message }`. With `wait` an unfinished run is watched to its end first.
 * `fixesRed` (a run id) lets the push pass, with a `notice`, only over that exact run with red jobs, finished or still running.
 * `hotfix` (a reason) lets it pass over a finished run whose red jobs are all Studio or Timetrack jobs that no path in
 * `changedPaths` reaches.
 */
export const ciGate = ({
  runs,
  reread,
  readAttempt,
  wait = false,
  watch,
  remote,
  branch,
  fixesRed,
  hotfix,
  changedPaths,
}) => {
  if (!runs)
    return {
      ok: false,
      message: `${CI_WORKFLOW} runs of ${remote}/${branch} could not be read (gh or git ls-remote failed); nothing pushed.`,
    };
  let run = newestRun(runs);
  let attempt = run?.status === 'completed' ? readAttempt(run) : undefined;
  for (
    let watched = 0;
    run && (attempt?.status ?? run.status) !== 'completed' && wait && watched < MAX_WATCHES;
    watched++
  ) {
    watch(run.databaseId);
    const again = reread();
    if (!again)
      return {
        ok: false,
        message: `${CI_WORKFLOW} runs of ${remote}/${branch} could not be read after waiting; nothing pushed.`,
      };
    run = newestRun(again);
    attempt = run?.status === 'completed' ? readAttempt(run) : undefined;
  }
  if (!run) return { ok: true };
  const matchesFixesRed = fixesRed !== undefined && String(run.databaseId) === String(fixesRed);
  if (run.status !== 'completed' && matchesFixesRed) attempt = readAttempt(run, { partial: true });
  const status = attempt?.status ?? run.status;
  if (status !== 'completed' && !(matchesFixesRed && attempt?.redJobs?.length))
    return {
      ok: false,
      message: `${CI_WORKFLOW} run ${run.databaseId} of ${remote}/${branch} is ${status} (${run.url}); nothing pushed. Wait for it or pass --wait.`,
    };
  if (!attempt)
    return {
      ok: false,
      message: `${CI_WORKFLOW} run ${run.databaseId} of ${remote}/${branch}: jobs of the newest attempt could not be read (${run.url}); nothing pushed.`,
    };
  if (attempt.redJobs.length) {
    if (matchesFixesRed)
      return {
        ok: true,
        notice: `pushing over red ${CI_WORKFLOW} run ${run.databaseId} (${run.url}) via --fixes-red`,
      };
    if (hotfix !== undefined)
      return hotfixVerdict({ redJobs: attempt.redJobs, changedPaths: changedPaths?.(), hotfix, run });
    const mismatch =
      fixesRed === undefined ? '' : ` --fixes-red ${fixesRed} does not match the newest run ${run.databaseId}.`;
    const jobs = attempt.redJobs.map((job) => `${job.name} (${job.conclusion})`).join(', ');
    return {
      ok: false,
      message: `${CI_WORKFLOW} run ${run.databaseId} of ${remote}/${branch} has red jobs in attempt ${attempt.number} (${run.url}): ${jobs}; nothing pushed.${mismatch} Fix it before pushing on top; if this push fixes it: --fixes-red ${run.databaseId}; a hotfix that leaves the red Studio or Timetrack jobs alone: --hotfix <reason>`,
    };
  }
  return { ok: true };
};

/** The file the pre-push hook reads: it holds the sha whose push suite ended ok. */
export const suiteStampPath = (cwd) =>
  resolve(
    cwd,
    spawnSync('git', ['rev-parse', '--git-path', 'pre-push-suite-ok'], { cwd, encoding: 'utf8' }).stdout.trim(),
  );

/** Takes the push slot, pushes `rev` (default HEAD; an ancestor of HEAD descending from `remote/branch`) to `next`, then releases the slot. Returns the exit code. */
export const pushNext = ({
  cwd,
  remote = 'origin',
  branch = 'next',
  holder,
  dryRun = false,
  mirror = mirrorDir(),
  log = console.error,
  suite = defaultSuite,
  ciRuns = defaultCiRuns,
  ciAttempt = defaultCiAttempt,
  wait = false,
  watch = defaultWatch,
  fixesRed,
  hotfix,
  changedPaths = defaultChangedPaths,
  sleep,
  now,
  rev,
}) => {
  const gh = { sleep, now, log };
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const sha = git('rev-parse', '--verify', '-q', `${rev ?? 'HEAD'}^{commit}`).stdout.trim();
  if (!sha) {
    log(`push-next: --sha ${rev} is not a commit; nothing pushed.`);
    return 1;
  }
  if (rev !== undefined) {
    if (git('merge-base', '--is-ancestor', sha, 'HEAD').status !== 0) {
      log(`push-next: --sha ${rev} is not an ancestor of HEAD; nothing pushed.`);
      return 1;
    }
    const remoteHead = git('rev-parse', '--verify', '-q', `refs/remotes/${remote}/${branch}`).stdout.trim();
    if (remoteHead && git('merge-base', '--is-ancestor', remoteHead, sha).status !== 0) {
      log(`push-next: --sha ${rev} does not descend from ${remote}/${branch}; nothing pushed.`);
      return 1;
    }
  }
  for (const line of uncommittedDesignRecordLines({ cwd })) log(line);
  const verdict = mirrorStatus(sha, mirror);
  if (verdict === 'red') {
    log(`push-next: the mirror judged ${sha.slice(0, 12)} red (${join(mirror, `${sha}.json`)}); commit a fix on top.`);
    return 1;
  }
  if (verdict !== 'green')
    log(
      `push-next: the mirror has ${verdict ? 'an error verdict' : 'no verdict'} for ${sha.slice(0, 12)}; only the pre-push suite checks it.`,
    );
  const gate = ciGate({
    runs: ciRuns({ cwd, remote, branch, gh }),
    reread: () => ciRuns({ cwd, remote, branch, gh }),
    readAttempt: (run, options) => ciAttempt({ cwd, run, gh, ...options }),
    wait,
    watch: (id) => watch({ cwd, id }),
    remote,
    branch,
    fixesRed,
    hotfix,
    changedPaths: () => changedPaths({ cwd, sha, remote, branch }),
  });
  if (gate.notice) log(`push-next: ${gate.notice}`);
  if (!gate.ok) {
    log(`push-next: ${gate.message}`);
    return 1;
  }
  if (dryRun) {
    log(`push-next: --dry-run, would push ${sha.slice(0, 12)} to ${remote} ${branch}`);
    return 0;
  }
  const claim = claimSlot({ cwd, holder, sha, remote, branch, log });
  if (claim.slot && !claim.ok) {
    log(`push-next: ${heldLine(claim.slot)}; push after its push or expiry.`);
    return 1;
  }
  if (claim.lost) {
    log('push-next: another builder claimed the push slot first; see `yarn push:slot status`.');
    return 1;
  }
  if (!claim.ok) log(`push-next: push slot not claimed, pushing anyway: ${claim.reason}`);
  if (branch === 'next') {
    const suiteStatus = suite({ cwd, sha, remote, branch });
    if (suiteStatus !== 0) {
      log('push-next: the push suite failed, nothing pushed, the push slot stays held.');
      return suiteStatus || 1;
    }
    writeFileSync(suiteStampPath(cwd), `${sha}\n`);
  }
  const pushed = spawnSync('git', ['push', remote, `${sha}:${branch}`], { cwd, stdio: 'inherit' });
  if (pushed.status !== 0) {
    log('push-next: push failed, the push slot stays held.');
    return pushed.status || 1;
  }
  const released = releaseSlot({ cwd, holder, remote, branch });
  log(released.ok ? 'push slot released' : `push slot not released: ${released.reason ?? 'held by another builder'}`);
  return 0;
};

const hotfixArg = (argv) => {
  const at = argv.indexOf('--hotfix');
  if (at === -1) return undefined;
  const reason = argv[at + 1];
  if (!reason || reason.startsWith('--')) {
    console.error('push-next: --hotfix needs a reason');
    process.exit(2);
  }
  return reason;
};

const fixesRedArg = (argv) => {
  const at = argv.indexOf('--fixes-red');
  if (at === -1) return undefined;
  const id = argv[at + 1];
  if (!id || !/^\d+$/.test(id)) {
    console.error('push-next: --fixes-red needs a numeric run id');
    process.exit(2);
  }
  return id;
};

const shaArg = (argv) => {
  const at = argv.indexOf('--sha');
  if (at === -1) return undefined;
  const rev = argv[at + 1];
  if (!rev || rev.startsWith('--')) {
    console.error('push-next: --sha needs a revision');
    process.exit(2);
  }
  return rev;
};

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exit(
    pushNext({
      cwd: resolve(import.meta.dirname, '../..'),
      dryRun: process.argv.includes('--dry-run'),
      wait: process.argv.includes('--wait'),
      fixesRed: fixesRedArg(process.argv),
      hotfix: hotfixArg(process.argv),
      rev: shaArg(process.argv),
    }),
  );
}
