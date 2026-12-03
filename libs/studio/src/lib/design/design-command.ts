import { withFailureExit } from './failure-line';
import { existsSync, realpathSync } from 'fs';
import { repairEditorTsconfigs } from './system/system-tsconfig';
import { resolve } from 'path';
import { DEFAULT_PORT, findCheckoutRoot, portOf, readConfig } from './design-config';
import { deadlineMsOf, withRunDeadline } from './run-deadline';
import { REQUEST_LOG_ENV } from './request-log';
import { sketchUsageErrorOf } from './sketch-usage';
import { buildStampOf } from './stamp';
import { startedByStudio } from './started-by-studio';
import { runningCliStaleWarning } from './stale-cli-dist';
import { designMocksFresh, guardsDesignMocks } from './system/stale-design-mocks';
import {
  realResidentClient,
  RESIDENT_SERVE,
  runsInResident,
  runThroughResident,
  sharedServeWanted,
  stopResident,
} from './resident/client';
import { recordRun, skipRunTimings, timingsFileOf } from './timings';

const realOf = (path: string) => (existsSync(path) ? realpathSync(path) : path);

/** Reads `--checkout <path>` out of an argument list, and answers with the path and the rest. */
const splitCheckout = (argv: string[], root: string) => {
  const index = argv.indexOf('--checkout');

  if (index === -1) return { target: realOf(findCheckoutRoot(root)), rest: argv };

  return {
    target: realOf(resolve(root, argv[index + 1] ?? '.')),
    rest: [...argv.slice(0, index), ...argv.slice(index + 2)],
  };
};

const helpModule = () => import('./design-help.js');

const HELP_FLAGS = new Set(['--help', '-h']);

const TIMED_COMMANDS = new Set([
  'actions',
  'check',
  'comment',
  'commit-hunks',
  'compare',
  'complete',
  'dom',
  'harness',
  'inbox',
  'legacy',
  'motion',
  'new',
  'part',
  'product',
  'ready',
  'shot',
  'sketch',
  'status',
  'stop',
  'studio',
  'system',
  'task',
  'token',
]);

const DRAWING_COMMANDS = new Set([
  'check',
  'shot',
  'compare',
  'ready',
  'harness',
  'motion',
  'dom',
  'actions',
  'complete',
]);
const DRAWING_SKETCH_COMMANDS = new Set(['check', 'ready', 'preview']);

/** Whether `et design <argv>` draws with the SDK libs, so it must not run on a stale build of them. */
export const drawsWithSdkLibs = (argv: string[]) => {
  const [command = '', subcommand = ''] = argv;

  if (command === 'sketch') return DRAWING_SKETCH_COMMANDS.has(subcommand);

  if (command === 'task') return argv.includes('--verify');

  return DRAWING_COMMANDS.has(command);
};

/**
 * `et design [checkout]` serves the variant frames of a checkout, and `et design check …` says why
 * a call does not render. Both work on any checkout that keeps a `.ethlete/design` folder, so a
 * repository needs no design tooling of its own.
 */
export const designCommand = (options: { root: string; argv: string[]; invocation: string }): Promise<number> =>
  withFailureExit(() => runDesignCommand(options));

const runDesignCommand = async (options: { root: string; argv: string[]; invocation: string }): Promise<number> => {
  const { root, argv, invocation } = options;

  if (argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    console.log((await helpModule()).helpOf(invocation));

    return 0;
  }

  if (argv.slice(1).some((arg) => HELP_FLAGS.has(arg))) {
    console.log((await helpModule()).subcommandHelpOf(invocation, argv));

    return 0;
  }

  const deadline = { argv, ms: deadlineMsOf(argv[0] ?? '') };

  if (!TIMED_COMMANDS.has(argv[0] ?? '')) return withRunDeadline(deadline, () => runDesign(options));

  const { target, rest } = splitCheckout(argv.slice(1), root);

  return withRunDeadline(deadline, () =>
    recordRun({ file: timingsFileOf(target), argv: [argv[0] ?? '', ...rest] }, () => runDesign(options)),
  );
};

const usageErrorOf = (options: { argv: string[]; invocation: string; root: string }) => {
  const { argv, invocation, root } = options;

  if (!drawsWithSdkLibs(argv) && !runsInResident(argv)) return null;

  const { rest } = splitCheckout(argv.slice(1), root);

  return argv[0] === 'sketch' ? sketchUsageErrorOf(rest, invocation) : null;
};

const runDesign = async (options: { root: string; argv: string[]; invocation: string }): Promise<number> => {
  const { root, argv, invocation } = options;
  const staleWarning = argv[0] === 'stamp' ? null : runningCliStaleWarning();

  if (staleWarning) console.error(staleWarning);

  if (argv[0] === 'stamp') {
    console.log(JSON.stringify(buildStampOf()));

    return 0;
  }

  const usageError = usageErrorOf({ argv, invocation, root });

  if (usageError) {
    for (const line of usageError) console.error(line);

    return 2;
  }

  repairEditorTsconfigs(splitCheckout(argv.slice(1), root).target);

  if (argv[0] === RESIDENT_SERVE || argv[0] === 'stop' || runsInResident(argv)) {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    if (argv[0] === RESIDENT_SERVE) {
      (await import('./system/own-scope.js')).enterDesignServerScope();

      return (await import('./resident/resident-process.js')).serveResident({ target });
    }

    const client = realResidentClient(buildStampOf().build);

    if (argv[0] === 'stop') return stopResident(target, client);
    if (guardsDesignMocks(argv) && !designMocksFresh({ target })) return 1;

    const answered = await runThroughResident({ target, argv: [argv[0] ?? '', ...rest], invocation, client });

    if (answered !== null) {
      skipRunTimings();

      return answered;
    }
  }

  let release: () => void = () => undefined;

  if (drawsWithSdkLibs(argv)) {
    const { target } = splitCheckout(argv.slice(1), root);
    const read = await (await import('./system/stale-dist.js')).readFreshDist({ target, config: readConfig(target) });

    if (!read.ok) return 1;

    release = read.release;
  }

  try {
    return await dispatchDesign({ root, argv, invocation });
  } finally {
    release();
  }
};

const dispatchDesign = async (options: { root: string; argv: string[]; invocation: string }): Promise<number> => {
  const { root, argv, invocation } = options;

  if (guardsDesignMocks(argv)) {
    const { target } = splitCheckout(argv.slice(1), root);

    if (!designMocksFresh({ target })) return 1;
  }

  if (argv[0] === 'check') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./check.js')).checkDesign({ target, argv: rest, invocation });
  }

  if (argv[0] === 'system') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/system-command.js')).designSystem({ target, argv: rest, invocation });
  }

  if (argv[0] === 'new') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./new-call.js')).newCall({ target, argv: rest, invocation });
  }

  if (argv[0] === 'product') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./product-command.js')).designProduct({ target, argv: rest, invocation });
  }

  if (argv[0] === 'studio') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./studio-open.js')).designStudio({ target, argv: rest, invocation });
  }

  if (argv[0] === 'legacy') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./legacy.js')).markLegacy({ target, argv: rest, invocation });
  }

  if (argv[0] === 'sketch') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./sketch-command.js')).designSketch({ target, argv: rest, invocation });
  }

  if (argv[0] === 'complete') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/complete-command.js')).designComplete({ target, argv: rest, invocation });
  }

  if (argv[0] === 'task') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/task-command.js')).designTask({ target, argv: rest, invocation });
  }

  if (argv[0] === 'harness') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/harness-command.js')).designHarness({ target, argv: rest, invocation });
  }

  if (argv[0] === 'compare') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/compare-command.js')).designCompare({ target, argv: rest, invocation });
  }

  if (argv[0] === 'dom') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/dom-command.js')).designDom({ target, argv: rest, invocation });
  }

  if (argv[0] === 'actions') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/actions-command.js')).designActions({ target, argv: rest, invocation });
  }

  if (argv[0] === 'ready') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/ready-command.js')).designReady({ target, argv: rest, invocation });
  }

  if (argv[0] === 'part') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./system/part-command.js')).designPart({ target, argv: rest, invocation });
  }

  if (argv[0] === 'shot') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return rest.includes('--asset')
      ? (await import('./asset-shot.js')).designAssetShot({ target, argv: rest, invocation })
      : (await import('./shot-command.js')).designShot({ target, argv: rest, invocation });
  }

  if (argv[0] === 'motion') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./motion-command.js')).designMotion({ target, argv: rest, invocation });
  }

  if (argv[0] === 'lint') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./lint-command.js')).designLint({ target, argv: rest, invocation });
  }

  if (argv[0] === 'mcp') {
    const { target, rest } = splitCheckout(argv.slice(1), root);
    const receipt = rest.includes('--receipt') ? rest[rest.indexOf('--receipt') + 1] : undefined;

    return (await import('./mcp-command.js')).designMcp({
      target,
      receipt: receipt ? resolve(root, receipt) : undefined,
    });
  }

  if (argv[0] === 'token') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./asset-shot.js')).designToken({ target, argv: rest, invocation });
  }

  if (argv[0] === 'commit-hunks') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./commit-hunks.js')).designCommitHunks({ target, argv: rest, invocation });
  }

  if (argv[0] === 'inbox') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./inbox-command.js')).designInbox({ target, argv: rest, invocation });
  }

  if (argv[0] === 'comment') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./inbox-command.js')).designComment({ target, argv: rest, invocation });
  }

  if (argv[0] === 'timings') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./timings-command.js')).designTimings({ target, argv: rest, invocation });
  }

  if (argv[0] === 'serve-state') {
    const { target } = splitCheckout(argv.slice(1), root);
    const config = readConfig(target);

    return (await import('./serve-state.js')).designServeState({
      base: `http://localhost:${config ? portOf(config) : DEFAULT_PORT}`,
      own: buildStampOf(),
    });
  }

  if (argv[0] === 'status') {
    const { target, rest } = splitCheckout(argv.slice(1), root);

    return (await import('./status.js')).designStatus({ target, argv: rest, invocation });
  }

  const { target, rest: afterCheckout } = splitCheckout(argv, root);
  const hostIndex = afterCheckout.indexOf('--host');
  const host = hostIndex === -1 ? undefined : afterCheckout[hostIndex + 1];
  const withoutHost =
    hostIndex === -1 ? afterCheckout : [...afterCheckout.slice(0, hostIndex), ...afterCheckout.slice(hostIndex + 2)];
  const logIndex = withoutHost.indexOf('--request-log');
  const requestLog = (logIndex === -1 ? undefined : withoutHost[logIndex + 1]) || process.env[REQUEST_LOG_ENV];
  const rest = logIndex === -1 ? withoutHost : [...withoutHost.slice(0, logIndex), ...withoutHost.slice(logIndex + 2)];
  const positional = rest[0];

  if (positional && !existsSync(resolve(root, positional))) {
    console.error(`unknown command or checkout "${positional}"`);
    console.error((await helpModule()).helpOf(invocation));

    return 2;
  }

  const served = positional ? realOf(resolve(root, positional)) : target;

  (await import('./system/stale-dist.js')).buildMissingDist({ target: served, config: readConfig(served) });
  (await import('./system/own-scope.js')).enterDesignServerScope();

  const { hostResidentInServe } = await import('./resident/resident-process.js');

  return (await import('./serve.js')).serveDesign({
    target: served,
    host,
    requestLog,
    reloadOnRebuild: !startedByStudio(),
    ...(sharedServeWanted(process.env)
      ? {
          hostResident: (shared) =>
            hostResidentInServe({
              target: served,
              shared,
              client: realResidentClient(buildStampOf().build),
              log: (line) => console.log(`design-explore: ${line}`),
            }),
        }
      : {}),
  });
};
