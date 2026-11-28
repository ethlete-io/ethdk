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

/** The CI (Next) runs of the head `remote/branch` points to, as `gh run list` reports them; undefined when they cannot be read. */
const defaultCiRuns = ({ cwd, remote, branch }) => {
  const head = spawnSync('git', ['ls-remote', remote, `refs/heads/${branch}`], { cwd, encoding: 'utf8' });
  const headSha = head.status === 0 ? head.stdout.split(/\s/)[0] : '';
  if (!headSha) return undefined;
  const list = spawnSync(
    'gh',
    ['run', 'list', '-b', branch, '-L', '20', '--json', 'databaseId,status,conclusion,headSha,workflowName,url'],
    { cwd, encoding: 'utf8' },
  );
  if (list.status !== 0) return undefined;
  try {
    return JSON.parse(list.stdout).filter((run) => run.headSha === headSha && run.workflowName === CI_WORKFLOW);
  } catch {
    return undefined;
  }
};

/** The completed CI run of the pushed head that did not end in `success`, or undefined when none did. */
export const failedCiRun = (runs) => runs?.find((run) => run.status === 'completed' && run.conclusion !== 'success');

/** The file the pre-push hook reads: it holds the sha whose push suite ended ok. */
export const suiteStampPath = (cwd) =>
  resolve(
    cwd,
    spawnSync('git', ['rev-parse', '--git-path', 'pre-push-suite-ok'], { cwd, encoding: 'utf8' }).stdout.trim(),
  );

/** Takes the push slot, pushes HEAD to `next`, then releases the slot. Returns the exit code. */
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
}) => {
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).stdout.trim();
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
  const failed = failedCiRun(ciRuns({ cwd, remote, branch }));
  if (failed) {
    log(
      `push-next: ${CI_WORKFLOW} run ${failed.databaseId} of ${remote}/${branch} ended ${failed.conclusion || 'without a conclusion'} (${failed.url}); nothing pushed. Fix it before pushing on top.`,
    );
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

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exit(pushNext({ cwd: resolve(import.meta.dirname, '../..'), dryRun: process.argv.includes('--dry-run') }));
}
