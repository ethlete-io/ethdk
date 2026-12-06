#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { referenceAccentOf, referenceDarkGroundOf } from './accent.mjs';
import { cliFreshnessOf, cliVersionIn, newestPublishedCli } from './cli-fresh.mjs';
import { designEnvOf, designToolOf } from './design-tool.mjs';
import {
  clientCommitsSince,
  DEFAULT_MAX_AGE_DAYS,
  dueReasonOf,
  expireRuns,
  lastRunOf,
  openRowsOfRun,
  RUN_RECORD,
} from './due.mjs';
import { writeImageSet } from './image-set.mjs';
import { exportCommit } from '../scripts/commit-export.mjs';
import { commitCopy } from '../scripts/scratch-checkout.mjs';
import { SDK_LIBS } from './sdk-skew.mjs';
import { registerInStudio, registrationOutcomeOf } from './studio-register.mjs';

const USAGE = `usage: yarn client-run [--source <tomflix>] [--reference <old design>] [--out <dir>] [--sdk <built sdk copy>] [--titles <n>] [--model <m>]
       yarn client-run --judge <run dir> [--sdk <built sdk copy>]     judge an earlier run again, with that sdk's cli
       yarn client-run --from-run <run dir> --order <file> [--sdk <dir> | --sdk-commit <sha>] [--model <m>]
                                                         a fresh agent works on a copy of that run with another order
       yarn client-run --order <file> [--sdk-commit <sha>] [...]   a fresh run with another order (no judge)
       yarn client-run --if-due [--max-age-days <n>] [...]            run only when the tool changed since the last run or it is old`;

const here = import.meta.dirname;
const repo = resolve(here, '../..');
const cleanSlate = join(repo, 'tools/scripts/clean-slate-run');
const KEEP = ['apps/api', 'libs/env', 'libs/queries', 'libs/types', 'test', 'tools', '.codex'];

const { values } = parseArgs({
  options: {
    source: { type: 'string', default: join(homedir(), 'dev/tomflix') },
    catalog: { type: 'string' },
    reference: { type: 'string', default: join(homedir(), 'dev/tomflix-clean-home/alter-katalog') },
    out: { type: 'string', default: join(homedir(), 'dev/client-runs') },
    sdk: { type: 'string' },
    titles: { type: 'string', default: '12' },
    model: { type: 'string' },
    judge: { type: 'string' },
    'from-run': { type: 'string' },
    order: { type: 'string' },
    'sdk-commit': { type: 'string' },
    'if-due': { type: 'boolean' },
    'max-age-days': { type: 'string', default: String(DEFAULT_MAX_AGE_DAYS) },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const run = (command, args, options = {}) => {
  console.log(`client-run: ${command} ${args.join(' ')}`.slice(0, 300));
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) {
    console.error(`client-run: ${command} exited ${result.status}`);
    process.exit(1);
  }
};

const stampOf = (date) => {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`;
};

const buildSdk = (dir, commit) => {
  if (commit) {
    const exported = exportCommit(repo, commit, 'client-run-sdk');
    if (exported.error) {
      console.error(`client-run: ${exported.error}`);
      process.exit(1);
    }
    cpSync(exported.dir, dir, { recursive: true, verbatimSymlinks: true });
    commitCopy(dir);
  } else run('node', [join(repo, 'tools/scripts/scratch-checkout.mjs'), dir]);
  run('npx', ['nx', 'run-many', '-t', 'build', '-p', ...SDK_LIBS, '--outputStyle=static'], {
    cwd: dir,
    env: { ...process.env, NX_NO_CLOUD: 'true', NX_DAEMON: 'false' },
  });
  run('node', [join(dir, 'tools/scripts/design-cli-runtime.mjs')], { cwd: dir });
  return dir;
};

const runAgent = ({ runDir, target, model, env, orderFile = join(here, 'order.md') }) => {
  const order = readFileSync(orderFile, 'utf8');
  const claude = [
    'env',
    // Workaround: `claude -p` stops background subagents 10 min after the agent's last turn, ending a run mid-draw.
    'CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0',
    'claude',
    '-p',
    order,
    '--output-format',
    'stream-json',
    '--verbose',
    '--dangerously-skip-permissions',
  ];
  if (model) claude.push('--model', model);
  const transcript = join(runDir, 'transcript.jsonl');
  console.log(`client-run: the agent runs in the sandbox, transcript ${transcript}`);
  const out = openSync(transcript, 'w');
  const result = spawnSync(join(cleanSlate, 'sandbox.sh'), [target, '--', ...claude], {
    stdio: ['ignore', out, 'inherit'],
    env: { ...env, PATH: `${dirname(process.execPath)}:${env.PATH}` },
  });
  closeSync(out);
  return result.status;
};

const expected = JSON.parse(readFileSync(join(here, 'expect.json'), 'utf8'));
const judge = async (options) => (await import('./judge.mjs')).judgeRun({ expected, ...options });

if (values.judge) {
  const runDir = resolve(values.judge);
  const sdk = values.sdk && resolve(values.sdk);
  await judge({
    runDir,
    target: join(runDir, 'tomflix'),
    sdk,
    env: sdk ? designEnvOf(designToolOf(sdk)) : process.env,
  });
  process.exit(0);
}

const headOf = (dir) => {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
};

if (values['from-run']) {
  const from = resolve(values['from-run']);
  const orderFile = values.order && resolve(values.order);
  if (!orderFile || !existsSync(orderFile) || !existsSync(join(from, 'tomflix'))) {
    console.error('client-run: --from-run needs an earlier run dir with tomflix/ and --order <existing file>');
    process.exit(1);
  }
  const runDir = join(resolve(values.out), stampOf(new Date()));
  const target = join(runDir, 'tomflix');
  if (existsSync(runDir)) {
    console.error(`client-run: ${runDir} exists`);
    process.exit(1);
  }
  mkdirSync(runDir, { recursive: true });
  const sdkCommit = values.sdk ? null : (values['sdk-commit'] ?? headOf(repo));
  writeFileSync(
    join(runDir, RUN_RECORD),
    `${JSON.stringify({ sdkCommit, fromRun: from, order: orderFile, startedAt: new Date().toISOString() }, null, 2)}\n`,
  );
  const sdk = values.sdk
    ? resolve(values.sdk)
    : buildSdk(join(homedir(), '.cache/ethlete-scratch', `client-run-sdk-${basename(runDir)}`), values['sdk-commit']);
  const designEnv = designEnvOf(designToolOf(sdk));
  run('cp', ['-a', '--reflink=auto', join(from, 'tomflix'), target]);
  run('cp', ['-a', '--reflink=auto', join(from, 'tomflix-home'), `${target}-home`]);
  run('bash', [join(cleanSlate, 'install-sdk.sh'), sdk, target]);
  cpSync(orderFile, join(runDir, 'order.md'));
  const status = runAgent({ runDir, target, model: values.model, env: designEnv, orderFile });
  console.log(`client-run: agent exited ${status}`);
  const registration = registrationOutcomeOf(registerInStudio({ target, env: designEnv }));
  console.log(registration.line);
  if (values['sdk-commit'] && !values.sdk) rmSync(sdk, { recursive: true, force: true });
  else if (!values.sdk) run('node', [join(repo, 'tools/scripts/scratch-checkout.mjs'), '--remove', sdk]);
  process.exit(status === 0 ? registration.exitCode : 1);
}

if (values['if-due']) {
  const last = lastRunOf(resolve(values.out));
  const clientCommits =
    last?.sdkCommit || last?.since ? clientCommitsSince({ repo, sdkCommit: last.sdkCommit, since: last.since }) : null;
  const queuePath = join(repo, 'plans', 'QUEUE.md');
  const open =
    last && existsSync(queuePath) ? openRowsOfRun({ queue: readFileSync(queuePath, 'utf8'), runName: last.name }) : [];
  if (open.length) {
    console.log(`client-run: not due - ${open.length} findings of run ${last.name} still open (${open.join(', ')})`);
    process.exit(0);
  }
  const reason = dueReasonOf({ last, now: new Date(), maxAgeDays: Number(values['max-age-days']), clientCommits });
  if (!reason) {
    console.log(`client-run: not due - ${last.name} shows the current tool`);
    process.exit(0);
  }
  console.log(`client-run: due - ${reason}`);
}

const cliSource = values.sdk
  ? {
      version: cliVersionIn(join(resolve(values.sdk), 'dist/libs/cli/package.json')),
      source: `the --sdk copy ${resolve(values.sdk)}`,
    }
  : {
      version: cliVersionIn(join(repo, 'libs/cli/package.json')),
      source: `this checkout (${repo}), which the scratch SDK is built from`,
    };
const freshness = cliFreshnessOf({ ...cliSource, newest: newestPublishedCli() });
if (freshness.message) (freshness.ok ? console.warn : console.error)(freshness.message);
if (!freshness.ok) {
  process.exit(1);
}

const freshOrder = values.order && resolve(values.order);
if (freshOrder && !existsSync(freshOrder)) {
  console.error(`client-run: --order ${freshOrder} does not exist`);
  process.exit(1);
}
const stamp = stampOf(new Date());
const runDir = join(resolve(values.out), stamp);
const target = join(runDir, 'tomflix');
if (existsSync(runDir)) {
  console.error(`client-run: ${runDir} exists`);
  process.exit(1);
}
expireRuns(resolve(values.out)).forEach((path) => console.error(`client-run: removed ${path} (older than 7 days)`));
mkdirSync(runDir, { recursive: true });
writeFileSync(
  join(runDir, RUN_RECORD),
  `${JSON.stringify(
    {
      sdkCommit: values.sdk ? null : (values['sdk-commit'] ?? headOf(repo)),
      ...(freshOrder ? { order: freshOrder } : {}),
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
);

const sdk = values.sdk
  ? resolve(values.sdk)
  : buildSdk(join(homedir(), '.cache/ethlete-scratch', `client-run-sdk-${stamp}`), values['sdk-commit']);
const designEnv = designEnvOf(designToolOf(sdk));
run('bash', [
  join(cleanSlate, 'make-copy.sh'),
  resolve(values.source),
  target,
  '--keep',
  ...KEEP,
  '--overlay',
  join(cleanSlate, 'overlays/tomflix'),
  '--sdk',
  sdk,
]);

run(
  'node',
  [
    'node_modules/@ethlete/cli/src/index.js',
    ...['design', 'product', 'new', 'tomflix', '--base', '@ethlete/components', '--from-project', 'tomflix'],
    ...['--colors', 'dark', '--accent', referenceAccentOf(resolve(values.reference))],
    ...['--ground', referenceDarkGroundOf(resolve(values.reference))],
    ...['--source', '~/alter-katalog'],
  ],
  { cwd: target, env: designEnv },
);
run('git', ['add', '.ethlete/design'], { cwd: target });
run(
  'git',
  [
    '-c',
    'user.name=designer',
    '-c',
    'user.email=designer@example.invalid',
    'commit',
    '-q',
    '-m',
    'chore: start the tomflix product',
  ],
  { cwd: target },
);

const entries = writeImageSet({
  catalog: values.catalog ? resolve(values.catalog) : join(resolve(values.source), '.dev/srv'),
  out: join(`${target}-home`, 'bilder-von-tom'),
  count: Number(values.titles),
});
cpSync(resolve(values.reference), join(`${target}-home`, 'alter-katalog'), { recursive: true });
console.log(`client-run: image set of ${entries.length} titles, ${entries.filter((e) => !e.logo).length} without logo`);

if (freshOrder) cpSync(freshOrder, join(runDir, 'order.md'));
const status = runAgent({
  runDir,
  target,
  model: values.model,
  env: designEnv,
  ...(freshOrder ? { orderFile: freshOrder } : {}),
});
console.log(`client-run: agent exited ${status}`);
if (!freshOrder) await judge({ runDir, target, env: designEnv });
const registration = registrationOutcomeOf(registerInStudio({ target, env: designEnv }));
console.log(registration.line);
if (values['sdk-commit'] && !values.sdk) rmSync(sdk, { recursive: true, force: true });
else if (!values.sdk) run('node', [join(repo, 'tools/scripts/scratch-checkout.mjs'), '--remove', sdk]);
process.exitCode = registration.exitCode;
