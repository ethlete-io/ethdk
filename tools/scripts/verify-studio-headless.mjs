#!/usr/bin/env node
import { spawn, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { HEAVY_LOCK_POLL_MS, holderLine, waitForNoHeavyRun } from './heavy-run-lock.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cliEntry = resolve(root, process.env['STUDIO_CLI_ENTRY'] ?? 'dist/libs/studio/src/bin.js');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

export const phaseLine = (phase, startedAt, now = Date.now()) =>
  `[studio-headless ${new Date(now).toISOString()} +${((now - startedAt) / 1000).toFixed(1)}s] ${phase}`;

export const listen = (server) => new Promise((done) => server.listen(0, '::1', () => done(server.address().port)));

export const serveStatic = (dir, answer) => {
  const requestLog = [];
  const server = createServer(async (request, response) => {
    const entry = { url: new URL(request.url, 'http://x').pathname, received: Date.now(), headers: null, done: null };

    requestLog.push(entry);
    response.once('finish', () => (entry.done = Date.now()));
    if (await answer?.(request, response)) return;
    const file = resolve(dir, `.${decodeURIComponent(new URL(request.url, 'http://x').pathname)}`);
    const path = file.startsWith(dir) && existsSync(file) && extname(file) ? file : join(dir, 'index.html');

    response.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream');
    entry.headers = Date.now();
    response.end(readFileSync(path));
  });

  server.requestLog = requestLog;

  return server;
};

export const designServerLogFile = (pid, env = process.env) => {
  const dir = resolve(root, env['STUDIO_E2E_LOG_DIR'] ?? 'tmp/studio-e2e-logs');
  const shard = (env['STUDIO_E2E_SHARD'] ?? 'local').replace(/\W+/g, '-');

  mkdirSync(dir, { recursive: true });

  return join(dir, `design-server-${shard}-${pid}.log`);
};

const spawnDesignServer = (checkout, stamp, echo, entry) =>
  new Promise((resolvePort, reject) => {
    stamp(`design server starting in ${checkout}`);
    const child = spawn(process.execPath, [entry, 'design', checkout], {
      cwd: checkout,
      env: { ...process.env, ETHLETE_DESIGN_LISTING_LOG: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const logFile = designServerLogFile(child.pid);
    const log = (text) => {
      try {
        appendFileSync(logFile, text);
      } catch {
        process.stderr.write(`[design server log] cannot write ${logFile}\n`);
      }
    };
    let output = '';
    let ready = false;
    const onData = (chunk) => {
      output += chunk;
      log(chunk);
      child.output = output;
      child.lastOutputAt = Date.now();
      if (echo) process.stderr.write(chunk);
      const port = /Local:\s+https?:\/\/localhost:(\d+)/.exec(stripVTControlCharacters(output))?.[1];

      if (port && !ready) {
        ready = true;
        stamp(`design server ready on port ${port}`);
        resolvePort({ child, port: Number(port) });
      }
    };

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code, signal) => {
      log(`\n[design server exited, code ${code}, signal ${signal}]\n`);
      reject(new Error(`design server exited with ${code}\n${output}`));
    });
  });

const EXIT_GRACE_MS = 500;
const STOP_TIMEOUT_MS = 10_000;

const stopDesignChild = async (child) => {
  if (!child) return;
  child.removeAllListeners('exit');
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((done) => {
    const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);

    child.once('exit', () => (clearTimeout(timer), done()));
    child.kill('SIGTERM');
  });
};

export const designChildState = async (child, tailLines = 40, lineChars = Infinity) => {
  if (child?.exitCode === null && child.signalCode === null)
    await new Promise((done) => {
      const timer = setTimeout(done, EXIT_GRACE_MS);

      child.once('exit', () => (clearTimeout(timer), done()));
    });
  const tail = stripVTControlCharacters(child?.output ?? '')
    .split('\n')
    .filter(Boolean)
    .slice(-tailLines)
    .map((line) => (line.length > lineChars ? `${line.slice(0, lineChars)}...` : line))
    .join('\n');
  const life = !child
    ? 'no design child'
    : child.exitCode === null && child.signalCode === null
      ? `design child pid ${child.pid} alive`
      : `design child pid ${child.pid} exited, code ${child.exitCode}, signal ${child.signalCode}`;

  const quiet = child?.lastOutputAt === undefined ? '' : `, last output ${Date.now() - child.lastOutputAt} ms ago`;

  return `${life}${quiet}, last output lines:\n${tail || '(none)'}`;
};

export const startDesignServer = (checkout, stamp, echo = false, entry = cliEntry) =>
  spawnDesignServer(checkout, stamp, echo, entry).catch(async (error) => {
    const taken = /Port (\d+) is already in use/.exec(stripVTControlCharacters(String(error?.message)))?.[1];

    if (!taken) throw error;
    const probe = createServer();

    process.env['DE_PORT'] = String(await listen(probe));
    probe.close();
    stamp(`design port ${taken} is taken, moving to ${process.env['DE_PORT']}`);

    return spawnDesignServer(checkout, stamp, echo, entry);
  });

export const missingBuildInputs = (checkout, entry = cliEntry) =>
  [
    [entry, 'npx nx build studio'],
    [join(checkout, 'dist/libs/components/package.json'), 'npx nx build components'],
  ]
    .filter(([path]) => !existsSync(path))
    .map(([path, command]) => `${path} is missing - run ${command}`);

/**
 * Links the `dist` of `workspace` into `checkout` when the checkout is a linked copy of it made before `dist` existed,
 * so the design server finds the lib builds `ensureCli` and its own missing-build step write there.
 */
export const linkWorkspaceDist = (checkout, workspace = root) => {
  const linkedNx = join(checkout, 'nx.json');
  const dist = join(workspace, 'dist');

  if (!existsSync(linkedNx) || !lstatSync(linkedNx).isSymbolicLink()) return;
  if (realpathSync(linkedNx) !== realpathSync(join(workspace, 'nx.json'))) return;
  if (existsSync(join(checkout, 'dist')) || !existsSync(dist)) return;

  symlinkSync(dist, join(checkout, 'dist'));
};

export const WEBKIT_BLIND_EXIT = 3;

export const webkitVerdict = (statuses) => {
  const named = (match) => Object.keys(statuses).filter((check) => match(statuses[check]));
  const failed = named((status) => status !== 0 && status !== WEBKIT_BLIND_EXIT);
  const blind = named((status) => status === WEBKIT_BLIND_EXIT);
  const lines = [
    ...(failed.length ? [`FAIL: ${failed.join(', ')}`] : []),
    ...(blind.length ? [`BLIND: ${blind.join(', ')} - the wheel control got no event, so the run proves nothing`] : []),
  ];

  return { exit: failed.length ? 1 : blind.length ? WEBKIT_BLIND_EXIT : 0, lines };
};

const rebuildCli = () =>
  execFileSync('npx', ['nx', 'build', 'studio'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NX_NO_CLOUD: 'true' },
  });

export const ensureCli = () => {
  if (!existsSync(cliEntry)) return rebuildCli();
  if (process.env['STUDIO_CLI_ENTRY']) return;
  const buildDir = resolve(dirname(cliEntry), '..');
  const { staleDesignBuildMessage } = createRequire(import.meta.url)(join(dirname(cliEntry), 'lib/source-hash.js'));
  if (!staleDesignBuildMessage({ root, buildDir })) return;
  console.log('[canvas-e2e] dist/libs/studio is stale, rebuilding it: npx nx build studio');
  rebuildCli();
  if (staleDesignBuildMessage({ root, buildDir })) {
    throw new Error('dist/libs/studio is still stale after npx nx build studio');
  }
};

export const DESIGN_LIBS = ['core', 'components'];

/**
 * Builds the libs the design server renders from (`DESIGN_LIBS`) when their `dist` is missing, as a fresh checkout
 * (a rack slot, a clean clone) has it. Answers the built project names.
 */
export const ensureLibBuilds = (
  workspace = root,
  { exists = existsSync, run = execFileSync, log = (line) => console.log(line) } = {},
) => {
  const missing = DESIGN_LIBS.filter((lib) => !exists(join(workspace, 'dist/libs', lib, 'package.json')));

  if (!missing.length) return [];
  log(`[canvas-e2e] dist/libs/{${missing.join(',')}} missing, building: npx nx run-many -t build -p ${missing}`);
  run('npx', ['nx', 'run-many', '-t', 'build', '-p', missing.join(',')], {
    cwd: workspace,
    stdio: 'inherit',
    env: { ...process.env, NX_NO_CLOUD: 'true' },
  });

  return missing;
};

export const STUDIO_BUILD_MAX_WAIT_MS = 15 * 60_000;

/**
 * Builds Studio into `outputPath` once no other process holds the heavy-run lock; throws after `maxWaitMs`.
 */
export const buildStudio = async (
  outputPath,
  stamp,
  {
    env = process.env,
    maxWaitMs = Number(env['ETHLETE_HEAVY_MAX_WAIT_MS']) || STUDIO_BUILD_MAX_WAIT_MS,
    pollMs = Number(env['ETHLETE_HEAVY_POLL_MS']) || HEAVY_LOCK_POLL_MS,
    run = execFileSync,
  } = {},
) => {
  stamp('studio build starting');
  const free = await waitForNoHeavyRun('studio build', { env, maxWaitMs, pollMs, log: stamp });

  if (!free.ok)
    throw new Error(
      `studio build: ${holderLine(free.holder)}, still after ${Math.round(maxWaitMs / 1000)}s; run again after it ends`,
    );
  run(
    'npx',
    ['nx', 'build', 'ethlete-studio', `--outputPath=${outputPath}`, '--excludeTaskDependencies', '--skip-nx-cache'],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...env, NX_NO_CLOUD: 'true', NX_DAEMON: 'false', ETHLETE_HEAVY_NO_WAIT: 'true' },
    },
  );
  stamp('studio build done');
};

const designHostManifest = join(root, 'apps/ethlete-studio/src-tauri/design-project/Cargo.toml');
const designHostBinary = join(dirname(designHostManifest), 'target/release/design-host');
let designHostBuilt = false;

export const ensureDesignHost = () => {
  if (designHostBuilt) return designHostBinary;
  execFileSync(
    'cargo',
    ['build', '--release', '--quiet', '--manifest-path', designHostManifest, '--bin', 'design-host'],
    {
      cwd: root,
      stdio: 'inherit',
    },
  );
  designHostBuilt = true;

  return designHostBinary;
};

/** Answers `design_project` with the app's own `project()` (the `design-host` bin), on the port the harness's server listens on. */
export const designProject = (checkout, designPort) => ({
  ...JSON.parse(execFileSync(ensureDesignHost(), [checkout], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })),
  port: designPort,
});

export const STUB_MCP_ENTRY = '/opt/Ethlete Studio/cli-runtime/src/bin.js';
export const STUB_CLAUDE_PLUGIN = '/opt/Ethlete Studio/claude-plugin';

const IDLE_HOST_COMMANDS = [
  'design_action_refused',
  'design_open_watch',
  'design_status_watch',
  'help_open',
  'studio_code_state',
  'studio_quit_for_rebuild',
  'update_ready',
  'update_restart',
  'window_chrome_watch',
];

export const studioHostAnswer = async (command, checkout, designPort) => {
  if (
    command === 'design_roots' ||
    command === 'design_roots_add' ||
    command === 'design_roots_search' ||
    command === 'design_roots_forget'
  )
    return { search: '', roots: [checkout] };
  if (command === 'design_scan') return [];
  if (command === 'design_project') return designProject(checkout, designPort);
  if (command === 'workspace_root') return checkout;
  if (command === 'design_mcp_entry') return STUB_MCP_ENTRY;
  if (command === 'design_claude_plugin') return STUB_CLAUDE_PLUGIN;
  if (command === 'workspace_status' || command === 'workspace_diff') return '';
  if (command === 'workspace_check') return 'git diff --check passed.';
  if (IDLE_HOST_COMMANDS.includes(command)) return null;
  if (command.startsWith('design_server_')) {
    return {
      port: designPort,
      listening: true,
      managed: false,
      foreign: false,
      stale: false,
      exited: false,
      log: [],
    };
  }

  throw new Error(`verify-studio-headless: host command ${command} is not stubbed`);
};

const studioShim = (chrome) => {
  const callbacks = new Map();
  let lastCallback = 0;
  window.__TAURI_INTERNALS__ = {
    invoke: (command, args) => {
      // Without an answer Studio's app initializer waits a full second for the chrome on every page load.
      if (command === 'window_chrome_watch') {
        setTimeout(
          () => callbacks.get(args.changes.id)?.({ index: 0, message: chrome?.value ?? null }),
          chrome?.delayMs ?? 0,
        );

        return Promise.resolve(null);
      }

      return window.__studioHost(command, args);
    },
    transformCallback: (callback) => {
      lastCallback += 1;
      callbacks.set(lastCallback, callback);

      return lastCallback;
    },
    unregisterCallback: (id) => callbacks.delete(id),
    convertFileSrc: (path) => path,
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
  };
};

const SERVE_ONLY_HOST_ROUTE = '/__host';

const serveOnlyScript = (view) =>
  `window.__studioHost = (command, args) =>
  fetch('${SERVE_ONLY_HOST_ROUTE}', { method: 'POST', body: JSON.stringify({ command, args }) }).then(async (response) => {
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.value;
  });
(${studioShim})(null);
${view ? `if (!localStorage.getItem('ethlete-studio.call-view')) localStorage.setItem('ethlete-studio.call-view', ${JSON.stringify(JSON.stringify(view))});` : ''}
`;

/** Answers the `POST /__host` route and `/__studio-serve-only.js` of a serve-only run; false leaves the request to the static server. */
export const serveOnlyAnswer = (dir, answer, view) => async (request, response) => {
  const { pathname } = new URL(request.url, 'http://x');

  if (request.method === 'POST' && pathname === SERVE_ONLY_HOST_ROUTE) {
    let body = '';

    for await (const chunk of request) body += chunk;
    response.setHeader('content-type', 'application/json');
    try {
      const { command } = JSON.parse(body);

      response.end(JSON.stringify({ value: (await answer(command)) ?? null }));
    } catch (error) {
      response.statusCode = 500;
      response.end(JSON.stringify({ error: String(error?.message ?? error) }));
    }

    return true;
  }

  if (request.method === 'GET' && (pathname === '/index.html' || !extname(pathname))) {
    response.setHeader('content-type', 'text/html');
    response.end(
      readFileSync(join(dir, 'index.html'), 'utf8').replace(
        '<head>',
        '<head><script src="/__studio-serve-only.js"></script>',
      ),
    );

    return true;
  }

  if (pathname === '/__studio-serve-only.js') {
    response.setHeader('content-type', 'text/javascript');
    response.end(serveOnlyScript(view));

    return true;
  }

  return false;
};

/**
 * The design server listens on `::1` only, so every address here is `[::1]`: `localhost` and `127.0.0.1` are refused from Node.
 * Builds Studio into a scratch folder, runs a design server and a static server of its own on free ports, and
 * calls `run({ page, studioUrl, designPort, restartDesign })` in headless Chromium (WebKit with `engine: 'webkit'`) with a
 * stubbed desktop shell. Stops only
 * what it started. `built` serves an existing Studio build folder instead of building one. `restartDesign(downMs)` stops
 * the design server, leaves its port refused for `downMs`, and starts a new one; pin the port with DE_PORT to keep it.
 * `studioServer.stop()` / `.start()` close and reopen the server of the Studio page on its port.
 * `onStep(name)` is called after each open step. `serveOnly: { view }` launches no browser: it serves the Studio build with the same shim, forwarding host commands over `POST /__host`,
 * and calls `run({ studioUrl, designPort })`. `chrome: { value, delayMs }` answers `window_chrome_watch` with `value` after `delayMs`, like the desktop shell does;
 * without it the stubbed shell answers `null` at once and Studio draws no title bar. `host(command, args, designPort)` answers
 * a host command first; `undefined` falls back to the single-checkout stub.
 */
export const withStudio = async (
  run,
  {
    checkout = root,
    build = true,
    built,
    chrome,
    echoDesign = false,
    engine = 'chromium',
    host,
    serveOnly,
    onStep,
  } = {},
) => {
  const startedAt = Date.now();
  const stamp = (phase) => console.log(phaseLine(phase, startedAt));
  const scratch = mkdtempSync(join(tmpdir(), 'studio-headless-'));
  const servers = [];
  let design;
  let browser;

  try {
    ensureCli();
    linkWorkspaceDist(checkout);
    ensureDesignHost();

    if (build && !built) await buildStudio(scratch, stamp);

    design = await startDesignServer(checkout, stamp, echoDesign);
    onStep?.('designServer');

    const browserDir = join(built ?? scratch, 'browser');
    const app = serveStatic(
      browserDir,
      serveOnly &&
        serveOnlyAnswer(browserDir, (command) => studioHostAnswer(command, checkout, design.port), serveOnly.view),
    );
    servers.push(app);
    const studioPort = await listen(app);
    onStep?.('staticServer');

    if (serveOnly) return await run({ studioUrl: `http://[::1]:${studioPort}`, designPort: design.port });

    stamp(`${engine} launching`);
    const { chromium, webkit } = await import('playwright');
    browser =
      engine === 'webkit'
        ? await webkit.launch()
        : await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] });
    onStep?.('launch');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    onStep?.('newPage');
    stamp(`${engine} launched`);

    await page.exposeFunction('__studioHost', async (command, args) => {
      const answer = await host?.(command, args, design.port);

      return answer === undefined ? studioHostAnswer(command, checkout, design.port) : answer;
    });
    await page.addInitScript(studioShim, chrome ?? null);

    const restartDesign = async (downMs) => {
      const stopped = design.child;

      design = null;
      stopped.removeAllListeners('exit');
      if (stopped.exitCode === null) {
        await new Promise((done) => {
          stopped.once('exit', done);
          stopped.kill('SIGTERM');
        });
      }
      await new Promise((done) => setTimeout(done, downMs));
      design = await startDesignServer(checkout, stamp, echoDesign);
    };

    const studioServer = {
      stop: () =>
        new Promise((done) => {
          app.close(() => done());
          app.closeAllConnections();
        }),
      start: () => new Promise((done) => app.listen(studioPort, '::1', () => done())),
    };

    stamp('first case starting');
    return await run({
      page,
      studioUrl: `http://[::1]:${studioPort}`,
      designPort: design.port,
      restartDesign,
      studioServer,
      staticRequestLog: app.requestLog,
      designChildState: (...shape) => designChildState(design?.child, ...shape),
    });
  } finally {
    await browser?.close();
    servers.forEach((server) => server.close());
    await stopDesignChild(design?.child);
    rmSync(scratch, { recursive: true, force: true });
  }
};

const serveOnlyMain = async (args, value) => {
  const zoom = args.includes('--zoom-fixture');
  const prepared = zoom
    ? execFileSync(process.execPath, [join(root, 'apps/ethlete-studio/e2e/canvas.e2e.mjs'), '--prepare-checkout'], {
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .pop()
    : null;
  const checkout = prepared ?? root;
  const view = zoom ? { checkout, systemProduct: 'studio', systemEntry: 'sketch:pages/system@zoom-budget' } : null;
  const built = value('--built', undefined);

  await withStudio(
    async ({ studioUrl, designPort }) => {
      console.log(`studio ${studioUrl}, design server http://[::1]:${designPort}`);
      if (prepared) console.log(`checkout ${prepared}`);
      await new Promise((done) => {
        process.once('SIGINT', done);
        process.once('SIGTERM', done);
      });
    },
    { checkout, built: built && resolve(built), build: !built, serveOnly: { view } },
  ).finally(() => {
    if (prepared) rmSync(prepared, { recursive: true, force: true });
  });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // macOS Maintenance Sleep freezes every process mid-run and reads as a design server stall.
  if (process.platform === 'darwin')
    spawn('caffeinate', ['-i', '-s', '-w', String(process.pid)], { detached: true, stdio: 'ignore' }).unref();

  const args = process.argv.slice(2);
  const value = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
  const out = resolve(value('--out', join(tmpdir(), 'studio-headless.png')));

  if (args.includes('--serve-only')) {
    await serveOnlyMain(args, value);
    process.exit(0);
  }

  await withStudio(async ({ page, studioUrl, designPort }) => {
    console.log(`studio ${studioUrl}, design server http://[::1]:${designPort}`);
    await page.goto(`${studioUrl}${value('--path', '/')}`);
    await page.waitForTimeout(Number(value('--wait', 4000)));
    await page.screenshot({ path: out });
    console.log(`screenshot ${out}`);
  });
}
