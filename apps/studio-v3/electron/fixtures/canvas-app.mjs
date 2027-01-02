import { spawn } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkedInCase } from './case-dir.mjs';
import { freePort } from './free-port.mjs';
import { stopApp } from './stop-app.mjs';
import { pageTreesIn } from './explorer-rows.mjs';

const headless = fileURLToPath(new URL('../headless.mjs', import.meta.url));
const round = fileURLToPath(new URL('./design-component-round/layouts-round-1', import.meta.url));

const LATE_ANSWER_MS = 30_000;

const answerBy = async (check, end, onError) => {
  let timer;
  const noAnswer = new Promise((resolve) => {
    timer = setTimeout(resolve, end - Date.now(), null);
  });
  const answer = (async () => check())().catch((error) => {
    onError(error);

    return null;
  });

  return Promise.race([answer, noAnswer]).finally(() => clearTimeout(timer));
};

export const waitFor = async (check, what, ms = 90_000, failureOf = () => undefined) => {
  const end = Date.now() + ms;
  let reason = '';
  for (;;) {
    const value = await answerBy(check, end + LATE_ANSWER_MS, (error) => (reason = `; last error: ${error.message}`));
    if (value) return value;
    const failure = failureOf();
    if (failure) throw failure;
    if (Date.now() > end) throw new Error(`timed out: ${what}${reason}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

/** Resolves once Studio has fitted the open page: the canvas draws it one step earlier, and the fit takes back a zoom made in between. */
export const canvasFitted = (page) =>
  waitFor(
    () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return view.fittedKey() === view.fitKey();
      }),
    'the canvas has fitted the page',
  );

/** Resolves once the open SDK component is compared and stands in its finished view: until then Studio shows its use at rest. */
export const componentFinished = (page, what) =>
  waitFor(
    () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const key = view.fitKey();

        return view.fittedKey() === key && !key.endsWith(':rest');
      }),
    what,
  );

/** Copies the checked-in case into `dir` as product "Produkt A" with one Angular round on its start page. */
export const canvasProductOf = async (dir) => {
  const project = join(dir, 'project');
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete', 'design');
  const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  await rename(join(design, name), join(design, 'produkt-a'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { 'produkt-a': entry } }, null, 2));
  await writeFile(join(design, 'produkt-a', 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const start = join(design, 'produkt-a', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(round, join(start, 'layouts-round-1'), { recursive: true });
  for (const ext of ['json', 'html', 'css', 'component.ts'])
    await rm(join(start, 'layouts-round-1', `variante-fehler.${ext}`));

  return { project, roundDir: join(start, 'layouts-round-1') };
};

const ERROR_LINES = 10;
const LAST_OUTPUT_MS = 1_000;

/** Follows the error output of the started `app`: `failureOf` gives the error once it ended, `lastLines` its last lines. */
export const endOf = (app) => {
  let errors = '';
  let failure;
  app.stderr.setEncoding('utf8').on('data', (chunk) => (errors = (errors + chunk).slice(-4_000)));
  const lastLines = () => errors.trim().split('\n').slice(-ERROR_LINES).join('\n');
  const end = (code, signal) => {
    failure ??= new Error(`Studio ended with ${signal ?? code} before it answered:\n${lastLines()}`);
  };
  app.once('close', end);
  app.once('exit', (code, signal) => setTimeout(end, LAST_OUTPUT_MS, code, signal).unref());

  return { failureOf: () => failure, lastLines };
};

const stopsIn = new Map();

/**
 * Makes the temporary folder a test gives `launchCanvasApp` as `dir`, and deletes it in `t.after` once every Studio
 * started in it has ended: `t.after` runs in the order of its calls, and a running Studio writes the folder again.
 */
export const studioDirOf = async (t, prefix) => {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  stopsIn.set(dir, []);
  t.after(async () => {
    await Promise.all(stopsIn.get(dir).map((stop) => stop()));
    stopsIn.delete(dir);
    await rm(dir, { recursive: true, force: true });
  });

  return dir;
};

/**
 * Starts a headless Studio with `args` on a free port for `project`, its config folders in `dir`; stops it in `t.after`.
 * A test that compares two pictures pixel for pixel sets `exactPixels`.
 */
export const launchCanvasApp = async (t, { dir, project, args = [], exactPixels = false, launcher = headless }) => {
  const cdpPort = await freePort();
  // With partial raster Chromium redraws only the changed part of a tile: under load the edges of an equal page differ.
  const exact = exactPixels ? ['--disable-partial-raster'] : [];
  const switches = [`--remote-debugging-port=${cdpPort}`, ...exact, ...args];
  const app = spawn('node', [launcher, ...switches], {
    env: {
      ...process.env,
      PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
      XDG_CONFIG_HOME: join(dir, 'config'),
      CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
      CODEX_HOME: join(dir, 'codex-config'),
      STUDIO_V3_PROJECT: project,
      STUDIO_V3_PORT: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const { failureOf } = endOf(app);
  let output = '';
  app.stdout.setEncoding('utf8').on('data', (chunk) => (output += chunk));
  const stop = async () => {
    await stopApp(app);
    app.stdout.destroy();
    app.stderr.destroy();
  };
  stopsIn.get(dir)?.push(stop);
  t.after(stop);
  const connect = () => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  const browser = await waitFor(connect, 'CDP', undefined, failureOf);
  t.after(() => browser.close().catch(() => undefined));
  const page = await waitFor(
    async () =>
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('http')),
    'Studio window',
    undefined,
    failureOf,
  );
  await page.setViewportSize({ width: 1600, height: 1000 });

  return { app, page, stop, output: () => output };
};

const PAINTED = '[data-frame-id="r1:variante-a:desktop"][data-ready] [data-design-host="r1:variante-a:desktop"] .marke';

/** The canvas frame of `page` once variant A paints on desktop, else null. */
export const paintedCanvasOf = async (page) => {
  const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
  if (!frame) return null;

  return (await frame.locator(PAINTED).count()) === 1 ? frame : null;
};

/** The Explorer tree of the product just chosen, once its start page is selected. */
export const startPageTreeOf = async (page) => {
  const tree = pageTreesIn(page);
  const open = tree
    .locator('[role="treeitem"][aria-level="1"]:not([aria-disabled="true"])')
    .filter({ has: page.getByText('Startseite', { exact: true }) });
  await open.waitFor({ timeout: 60_000 });
  if ((await open.getAttribute('aria-selected')) !== 'true') await open.click();
  await open.and(page.locator('[aria-selected="true"]')).waitFor({ timeout: 60_000 });

  return tree;
};

/** Opens the start page of "Produkt A" and resolves with the canvas frame once variant A paints. */
export const openCanvas = async (page) => {
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

  return waitFor(() => paintedCanvasOf(page), 'an Angular variant painted');
};

/** The text of the desktop variant A brand in `frame`. */
/** The one frame an opened component is drawn in, from the first place that shows it. */
export const drawingFrameOf = (id, device = 'desktop') => `drawing-${id}-${id}:${device}`;
export const brandOf = async (frame) => (await frame.locator(PAINTED).textContent()).trim();

/** Pids of the processes in the process group `pgid` whose command line contains `needle`. */
export const groupPidsOf = async (pgid, needle) => {
  const pids = [];
  for (const entry of await readdir('/proc')) {
    if (!/^\d+$/u.test(entry)) continue;
    try {
      const stat = await readFile(`/proc/${entry}/stat`, 'utf8');
      const group = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[2]);
      if (group !== pgid) continue;
      if ((await readFile(`/proc/${entry}/cmdline`, 'utf8')).includes(needle)) pids.push(Number(entry));
    } catch {
      continue;
    }
  }

  return pids;
};
