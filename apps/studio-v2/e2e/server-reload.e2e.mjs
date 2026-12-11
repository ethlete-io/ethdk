import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Usage: node apps/studio-v2/e2e/server-reload.e2e.mjs [<product dir>], run inside a scratch copy of this repo
// (`yarn scratch:checkout <dir>`): it commits, checks out and rewrites files of the checkout it runs in.
const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const app = join(workspace, 'apps/studio-v2');
const project = resolve(process.argv[2] ?? join(app, 'e2e/fixture-project'));
const shot = process.env['STUDIO_V2_RELOAD_SHOT'] ?? null;
const git = (...args) => execFileSync('git', ['-C', workspace, ...args], { encoding: 'utf8' }).trim();
const WATCHERS = new Set(['FSEventWrap', 'StatWatcher']);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

if (Number(git('rev-list', '--count', 'HEAD')) > 50) {
  console.error('server reload e2e refused: run it in a scratch copy, it rewrites the checkout it runs in');
  process.exit(1);
}

const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
const port = await freePort();
const base = `http://127.0.0.1:${port}`;

const serverFiles = readdirSync(join(app, 'server'))
  // studio-server-plugin.mts is the one server file vite.config.mts imports: a change to it restarts by design.
  .filter((name) => name.endsWith('.mts') && !/\.test\.|fixture|^studio-server-plugin\./u.test(name))
  .map((name) => join(app, 'server', name));
const appFiles = ['sdk-scope.mts', 'scope-rows.mts', 'theme-exports.mts', 'current-steps.mts', 'app.component.ts']
  .map((name) => join(app, 'src/app', name))
  .filter((file) => existsSync(file));
const touched = [...serverFiles, ...appFiles].slice(0, 80);

const start = git('rev-parse', '--abbrev-ref', 'HEAD');
const other = 'server-reload-e2e';
git('checkout', '-q', '-b', other);
for (const file of touched) appendFileSync(file, '\n// server reload e2e: the other side of the checkout\n');
git('add', '--', ...touched);
git('-c', 'user.name=e2e', '-c', 'user.email=e2e@localhost', 'commit', '-q', '--no-verify', '-m', 'reload e2e');
git('checkout', '-q', start);

const log = [];
const vite = spawn(
  process.execPath,
  [join(workspace, 'node_modules/vite/bin/vite.js'), '--config', join(app, 'vite.config.mts'), '--host', '127.0.0.1'],
  {
    cwd: workspace,
    env: { ...process.env, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port), STUDIO_V2_SDK: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
for (const stream of [vite.stdout, vite.stderr]) stream.on('data', (chunk) => log.push(String(chunk)));

const down = [];
let polling = true;
const poll = async () => {
  while (polling) {
    const up = await new Promise((done) => {
      const socket = connect(port, '127.0.0.1');
      socket.once('connect', () => (socket.destroy(), done(true)));
      socket.once('error', () => done(false));
    });
    if (!up && serverUp) down.push(Date.now());
    await wait(5);
  }
};
let serverUp = false;
const failures = [];
const browser = await chromium.launch();

try {
  for (let tries = 0; !serverUp; tries++) {
    if (tries > 600) throw new Error(`vite did not start:\n${log.join('')}`);
    serverUp = await fetch(`${base}/`).then(
      (res) => res.ok,
      () => false,
    );
    if (!serverUp) await wait(100);
  }
  const polled = poll();
  const stats = async () => {
    const res = await fetch(`${base}/api/studio-server`).catch(() => null);

    return res?.ok && res.headers.get('content-type')?.includes('json') ? res.json() : null;
  };
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const refused = [];
  page.on('requestfailed', (request) => refused.push(`${request.failure()?.errorText} ${request.url()}`));
  const rendered = () =>
    page
      .evaluate(() => (document.querySelector('et-studio-v2-root')?.textContent?.trim().length ?? 0) > 0)
      .catch(() => false);

  await page.goto(base);
  for (let tries = 0; !(await rendered()); tries++) {
    if (tries > 600) throw new Error('Studio did not render before the checkout');
    await wait(100);
  }
  await wait(3000);
  const fresh = await stats();

  for (const target of [other, start]) {
    git('checkout', '-q', target);
    await wait(6000);
  }
  for (const file of serverFiles.slice(0, 10)) {
    appendFileSync(file, '\n// server reload e2e: staggered\n');
    await wait(1700);
  }
  await wait(15000);

  const after = await stats();
  const restarts = log.join('').match(/restarting server/gu)?.length ?? 0;
  const onError = page.url().startsWith('chrome-error://');
  const shown = !onError && (await rendered());

  if (shot) await page.screenshot({ path: shot });
  if (restarts) failures.push(`vite restarted the server ${restarts}x`);
  if (down.length) failures.push(`the port was down ${down.length}x (5 ms polls)`);
  if (!shown) failures.push(`the page is not rendered (${onError ? 'chrome-error' : page.url()})`);
  if (!fresh || !after) failures.push('no /api/studio-server: the leak count cannot be read');
  else
    for (const key of ['watcherListeners', 'httpServerListeners', 'openStreams'])
      if (after[key] !== fresh[key]) failures.push(`${key}: ${fresh[key]} at start, ${after[key]} after the changes`);
  const watchersOf = (stats) => stats?.activeResources.filter((type) => WATCHERS.has(type)).length;
  if (fresh && after && watchersOf(after) !== watchersOf(fresh))
    failures.push(`file watchers: ${watchersOf(fresh)} at start, ${watchersOf(after)} after the changes`);

  console.log(
    JSON.stringify(
      {
        touched: touched.length,
        restarts,
        portDown: down.length,
        rendered: shown,
        refused: refused.length,
        generation: [fresh?.generation, after?.generation],
        fresh: fresh && { ...fresh, activeResources: undefined, fileWatchers: watchersOf(fresh) },
        after: after && { ...after, activeResources: undefined, fileWatchers: watchersOf(after) },
        restartLines: log
          .join('')
          .split('\n')
          .filter((line) => line.includes('restarting server')),
      },
      null,
      2,
    ),
  );
  polling = false;
  await polled;
} catch (error) {
  failures.push(String(error?.stack ?? error));
} finally {
  polling = false;
  await browser.close();
  vite.kill('SIGTERM');
  git('checkout', '-q', '--', '.');
  git('checkout', '-q', start);
  git('branch', '-q', '-D', other);
}

if (failures.length) {
  console.error(`server reload e2e failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('server reload e2e passed');
