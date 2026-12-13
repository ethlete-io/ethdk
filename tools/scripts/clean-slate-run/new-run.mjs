#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const USAGE =
  'usage: yarn test-run:new <base> <run-dir> [--product <name>] [--sdk <dir>] [--port <n>] [--session <name>] [--headless]';
const SDK_REPO = resolve(import.meta.dirname, '../../..');
const DROPPED = ['.mcp.json', '.agents/skills/ethlete-design-exploration', '.claude/skills/ethlete-design-exploration'];
const KEPT_IGNORED = ['node_modules/'];
const RESERVED_PORTS = new Set([4221, 4402, 4492]);
const FIRST_PORT = 4510;

/** Reads the command line: the options of `createTestRun`, or `{ error, code }`. */
export const testRunArgsOf = (args) => {
  const positional = [];
  const options = { headless: false };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--help' || arg === '-h') return { error: USAGE, code: 0 };
    if (arg === '--headless') options.headless = true;
    else if (['--product', '--sdk', '--port', '--session'].includes(arg)) {
      const value = args[++index];
      if (!value || value.startsWith('-')) return { error: `${arg} needs a value\n${USAGE}`, code: 2 };
      options[arg.slice(2)] = arg === '--port' ? Number(value) : value;
    } else if (arg.startsWith('-')) return { error: `unknown flag ${arg}\n${USAGE}`, code: 2 };
    else positional.push(arg);
  }
  if (positional.length !== 2) return { error: USAGE, code: 2 };
  if (options.port !== undefined && !(Number.isInteger(options.port) && options.port > 0 && options.port < 65536))
    return { error: '--port must be an integer from 1 to 65535', code: 2 };
  const run = resolve(positional[1]);
  return {
    ...options,
    base: resolve(positional[0]),
    run,
    sdk: resolve(options.sdk ?? `${run}-sdk`),
    session: options.session ?? `studio-v2-${basename(run)}`,
  };
};

/** The one product of the base's `.ethlete/design/config.json`, or the one `requested` names. */
export const productOf = (base, requested) => {
  const config = join(base, '.ethlete/design/config.json');
  if (!existsSync(config)) return { error: `${base} has no .ethlete/design/config.json` };
  const products = Object.keys(JSON.parse(readFileSync(config, 'utf8')).products ?? {});
  if (requested)
    return products.includes(requested)
      ? { product: requested }
      : { error: `${base} has no product ${requested}; it has: ${products.join(', ') || 'none'}` };
  if (products.length === 1) return { product: products[0] };
  return { error: `${base} has ${products.length} products (${products.join(', ')}); name one with --product` };
};

export const sampleDataDir = (root, product) => join(root, '.ethlete/design', product, 'sample-data');

const partExists = (productDir, part) => existsSync(join(productDir, part));

/** A product's config without the entries that name a part or file no longer in its folder: `tokens`, `seeded`, `generated`, `generatedFiles`. */
const withoutDeadPartRefs = (entry, productDir) => {
  const live = { ...entry };
  if (live.tokens) live.tokens = live.tokens.filter((part) => partExists(productDir, part));
  if (live.seeded)
    live.seeded = Object.fromEntries(Object.entries(live.seeded).filter(([part]) => partExists(productDir, part)));
  if (live.generated) live.generated = live.generated.filter(({ part }) => partExists(productDir, part));
  if (live.generatedFiles)
    live.generatedFiles = live.generatedFiles.filter((file) => existsSync(join(productDir, file)));
  return live;
};

/**
 * Empties every product of the run's design down to its sample data: no parts, sketches, flows or comments,
 * and no config entry that names one of them.
 */
export const emptyDesign = (root) => {
  const configPath = join(root, '.ethlete/design/config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  for (const [product, entry] of Object.entries(config.products ?? {})) {
    const dir = join(root, '.ethlete/design', product);
    if (existsSync(dir))
      for (const name of readdirSync(dir))
        if (name !== basename(sampleDataDir(root, product))) rmSync(join(dir, name), { recursive: true, force: true });
    config.products[product] = withoutDeadPartRefs(entry, dir);
  }
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
};

const hasSampleData = (root, product) => {
  const dir = sampleDataDir(root, product);
  return existsSync(dir) && readdirSync(dir).length > 0;
};

const run = (command, args, options = {}) => spawnSync(command, args, { encoding: 'utf8', ...options });

/** Copies the base's working tree with its `.git`, reflinks included; drops ignored files except `node_modules`. */
export const copyWorkingTree = (base, target) => {
  const copy = run('cp', ['-a', '--reflink=auto', base, target]);
  if (copy.status !== 0) return { error: copy.stderr.trim() || `cp exited ${copy.status}` };
  const ignored = run('git', ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'], {
    cwd: target,
  });
  if (ignored.status !== 0) return { error: `git ls-files in ${target}: ${ignored.stderr.trim()}` };
  for (const path of ignored.stdout.split('\0').filter(Boolean))
    if (!KEPT_IGNORED.includes(path)) rmSync(join(target, path), { recursive: true, force: true });
  return {};
};

export const studioCommand = ({ run: project, sdk, port, headless }) =>
  `STUDIO_V2_PROJECT=${project} STUDIO_V2_SDK=${sdk} STUDIO_V2_PORT=${port} npx nx run studio-v2:${headless ? 'electron-headless' : 'app'}; exec "$SHELL"`;

const defaultTools = {
  copy: copyWorkingTree,
  scratchCheckout: (dir) => run('node', [join(SDK_REPO, 'tools/scripts/scratch-checkout.mjs'), dir], { cwd: SDK_REPO }),
  tmuxHasSession: (session) => run('tmux', ['has-session', '-t', `=${session}`]).status === 0,
  tmuxNewSession: (session, cwd, command) => run('tmux', ['new-session', '-d', '-s', session, '-c', cwd, command]),
  portTaken: (port) =>
    new Promise((resolvePort) => {
      const probe = createServer();
      probe.once('error', () => resolvePort(true));
      probe.listen(port, '127.0.0.1', () => probe.close(() => resolvePort(false)));
    }),
};

const freePort = async (portTaken) => {
  for (let port = FIRST_PORT; port < FIRST_PORT + 100; port++)
    if (!RESERVED_PORTS.has(port) && !(await portTaken(port))) return port;
  return undefined;
};

/**
 * Creates a test run of a base product: its working tree with untracked sample data and `.git`, reflinked
 * `node_modules`, an empty design that keeps only each product's sample data, no old design skill or `.mcp.json`,
 * an SDK scratch checkout, and Studio in a tmux session.
 * Refuses before it creates anything when the base product has no sample data.
 */
export const createTestRun = async (options, tools = defaultTools) => {
  const { base, run: target, sdk, session } = options;
  if (!existsSync(join(base, '.git'))) return { error: `${base} is no git checkout` };
  const found = productOf(base, options.product);
  if (found.error) return found;
  const { product } = found;
  if (!hasSampleData(base, product))
    return {
      error: `${sampleDataDir(base, product)} is missing or empty; a test run without sample data shows no demo content. Add it to the base first.`,
    };
  for (const dir of [target, sdk]) if (existsSync(dir)) return { error: `${dir} exists` };
  if (tools.tmuxHasSession(session)) return { error: `tmux session ${session} exists` };
  const port = options.port ?? (await freePort(tools.portTaken));
  if (!port) return { error: `no free Studio port from ${FIRST_PORT}` };
  if (RESERVED_PORTS.has(port)) return { error: `port ${port} belongs to another Studio; pick another` };
  if (await tools.portTaken(port)) return { error: `port ${port} is in use` };

  const copied = tools.copy(base, target);
  if (copied.error) return { error: copied.error };
  if (!hasSampleData(target, product)) return { error: `the copy lost ${sampleDataDir(target, product)}` };
  for (const path of DROPPED) rmSync(join(target, path), { recursive: true, force: true });
  emptyDesign(target);

  const scratch = tools.scratchCheckout(sdk);
  if (scratch.status !== 0) return { error: `scratch checkout ${sdk}: ${scratch.stderr?.trim() || scratch.status}` };

  const command = studioCommand({ run: target, sdk, port, headless: options.headless });
  const started = tools.tmuxNewSession(session, sdk, command);
  if (started.status !== 0)
    return { error: `tmux new-session ${session}: ${started.stderr?.trim() || started.status}` };
  return { run: target, sdk, session, port, product };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const parsed = testRunArgsOf(process.argv.slice(2));
  if (parsed.error) {
    console.error(parsed.error);
    process.exit(parsed.code);
  }
  const result = await createTestRun(parsed);
  if (result.error) {
    console.error(`test-run: ${result.error}`);
    process.exit(1);
  }
  console.log(`test-run: ${result.product} in ${result.run}, SDK ${result.sdk}`);
  console.log(
    `test-run: Studio on http://127.0.0.1:${result.port}/ in tmux ${result.session} (tmux attach -t ${result.session})`,
  );
  console.log(
    `test-run: remove with tmux kill-session -t ${result.session} && yarn scratch:checkout --remove ${result.sdk} && rm -rf ${result.run}`,
  );
}
