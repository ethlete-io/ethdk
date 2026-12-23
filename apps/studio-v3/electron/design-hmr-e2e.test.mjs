import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import {
  brandOf,
  canvasProductOf,
  launchCanvasApp,
  openCanvas,
  paintedCanvasOf,
  waitFor,
} from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { quietBrowser } from './headless-electron.mjs';

const viteChild = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));
const SETTLE_MS = 3000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Counts the navigations of every frame of `page` from now on and marks each frame's document, so a reload shows twice. */
const reloadCounterOf = async (page) => {
  const state = { navigations: 0 };
  page.on('framenavigated', () => (state.navigations += 1));
  const mark = async () => {
    for (const frame of page.frames()) await frame.evaluate(() => (window.__hmrMark = true)).catch(() => undefined);
  };
  await mark();
  state.survivors = async () => {
    const marks = await Promise.all(
      page.frames().map((frame) => frame.evaluate(() => window.__hmrMark === true).catch(() => null)),
    );

    return marks.filter((marked) => marked === false).length;
  };

  return state;
};

const expectNoReload = async (counter) => {
  assert.equal(counter.navigations, 0, 'no frame navigated');
  assert.equal(await counter.survivors(), 0, 'no frame lost its document marker');
};

test(
  'an html save updates the canvas and a delete + create of variante-a.html shows the new template, both without a reload',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-design-hmr-'));
    const { project, roundDir } = await canvasProductOf(dir);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const canvas = await openCanvas(page);
    assert.equal(await brandOf(canvas), 'a0');
    const counter = await reloadCounterOf(page);
    const htmlFile = join(roundDir, 'variante-a.html');
    const html = await readFile(htmlFile, 'utf8');

    await writeFile(htmlFile, html.replace('>a0<', '>a1<'));
    await waitFor(
      async () => {
        const frame = await paintedCanvasOf(page);
        return frame && (await brandOf(frame)) === 'a1';
      },
      'the html save reaches the canvas',
      60_000,
    );
    await wait(SETTLE_MS);
    await expectNoReload(counter);

    await rm(htmlFile);
    await wait(300);
    await writeFile(htmlFile, html.replace('>a0<', '>a2<'));
    await waitFor(
      async () => {
        const frame = await paintedCanvasOf(page);
        return frame && (await brandOf(frame)) === 'a2';
      },
      'the re-created variante-a.html shows in the canvas',
      60_000,
    );
    await wait(SETTLE_MS);
    await expectNoReload(counter);

    await t.test('a component class edit remounts with fresh CSS and no NG0912', async () => {
      const messages = [];
      page.on('console', (message) => messages.push(message.text()));
      const frameSite = (device) => canvas.locator(`[data-design-host="r1:variante-a:${device}"] > [data-free-body]`);
      const cssScope = (site) =>
        site.evaluate((host) => host.getAttributeNames().find((name) => name.startsWith('_nghost-')));
      const before = await cssScope(frameSite('desktop'));
      assert.ok(before);
      const file = join(roundDir, 'variante-a.component.ts');
      const source = await readFile(file, 'utf8');
      const cssFile = join(roundDir, 'variante-a.css');
      await writeFile(cssFile, `${await readFile(cssFile, 'utf8')}\n.marke { --studio-reload: 2; }\n`);
      await writeFile(file, source.replace('Etikett 0', 'Etikett 1'));
      await waitFor(
        async () => (await frameSite('desktop').locator('.etikett').textContent()) === 'Etikett 1',
        'the changed class paints',
        60_000,
      );
      await wait(SETTLE_MS);
      assert.deepEqual(
        messages.filter((message) => message.includes('NG0912')),
        [],
      );
      const after = await cssScope(frameSite('desktop'));
      assert.ok(after);
      assert.notEqual(after, before);
      assert.equal(await cssScope(frameSite('phone')), after);
      assert.equal(
        await frameSite('desktop')
          .locator('.marke')
          .evaluate((element) => getComputedStyle(element).getPropertyValue('--studio-reload').trim()),
        '2',
      );
      await expectNoReload(counter);
    });
  },
);

test(
  'saving the tsconfig of a project that is no longer open reloads neither the shell nor the canvas',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-design-hmr-closed-'));
    const projects = {};
    for (const name of ['a', 'b']) {
      projects[name] = join(dir, name);
      await mkdir(join(projects[name], '.ethlete', 'design', 'produkt'), { recursive: true });
      await writeFile(
        join(projects[name], '.ethlete', 'design', 'produkt', 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { strict: true } }),
      );
    }
    const port = await freePort();
    const child = fork(viteChild, [], {
      env: { ...process.env, STUDIO_V3_PROJECT: projects.a, STUDIO_V3_PORT: String(port) },
      stdio: ['pipe', 'pipe', 'inherit', 'ipc'],
    });
    t.after(() => child.kill('SIGKILL'));
    child.stdout.resume();
    const origin = `http://127.0.0.1:${port}`;
    await waitFor(async () => (await fetch(`${origin}/canvas.html`)).ok, 'Vite answers');
    const browser = await chromium.launch(quietBrowser);
    t.after(() => browser.close());
    t.after(() => rm(dir, { recursive: true, force: true }));
    const shell = await browser.newPage();
    await shell.goto(`${origin}/index.html`);
    const canvas = await browser.newPage();
    await canvas.goto(`${origin}/canvas.html`);
    await wait(SETTLE_MS);

    const switched = new Promise((resolve) =>
      child.on('message', (message) => message?.type === 'studio:design-root-ready' && resolve()),
    );
    child.send({ type: 'studio:design-root', root: join(projects.b, '.ethlete', 'design') });
    await switched;
    const counters = [await reloadCounterOf(shell), await reloadCounterOf(canvas)];

    const closedTsconfig = join(projects.a, '.ethlete', 'design', 'produkt', 'tsconfig.json');
    await writeFile(closedTsconfig, JSON.stringify({ compilerOptions: { strict: false } }));
    await wait(SETTLE_MS);
    for (const counter of counters) await expectNoReload(counter);
  },
);
