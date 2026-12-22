import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { waitFor } from './fixtures/canvas-app.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { PRODUCTS } from './fixtures/split-page.mjs';
import { stopApp } from './fixtures/stop-app.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_PICK_SHOTS'];
const DEVICES = ['desktop', 'phone'];
const COMMENT = 'Zeig hier mehr auf einmal.';

const CSS = `main { color: var(--et-surface-text, #fff); display: grid; gap: 24px; padding: 32px; }
h1 { font-size: 32px; font-weight: 700; }
ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
li { border: 1px solid currentColor; border-radius: 8px; padding: 16px; }
@media (max-width: 600px) { main { padding: 16px; } ul { grid-template-columns: 1fr; } }`;

const CASES = [
  {
    ...PRODUCTS[0],
    title: 'Laden',
    element: 'regal',
    component: 'angebot',
    componentName: 'Angebotskachel',
    next: `<main data-section="regal" data-name="Regal"><h1>Neu im Regal</h1><ul><li>Tasse aus Steingut</li><li>Leinentuch</li><li>Holzbrett</li></ul></main>\n`,
  },
  {
    ...PRODUCTS[1],
    title: 'Verein',
    element: 'kalender',
    component: 'verein',
    componentName: 'Vereinskachel',
    next: `<main data-section="kalender" data-name="Kalender"><h1>Nächste Termine</h1><ul><li>Lauftreff am Dienstag</li><li>Hallentraining am Freitag</li><li>Sommerfest im Juni</li></ul></main>\n`,
  },
];

const SHOTS_AFTER_PICK_MS = [0, 250, 500, 1000, 2000, 5000];

const luminanceOf = async (png, box) => {
  const [left, top, width, height] = [box.x, box.y, box.width, box.height].map(Math.round);
  const { channels } = await sharp(png).removeAlpha().extract({ left, top, width, height }).greyscale().stats();

  return channels[0];
};

const writeAll = async (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
};

const variantFiles = (round, id, html) => ({
  [`pages/start/layouts-round-${round}/${id}.html`]: html,
  [`pages/start/layouts-round-${round}/${id}.css`]: CSS,
  [`pages/start/layouts-round-${round}/${id}.json`]: JSON.stringify({ name: id, why: 'Ein Satz.', recommended: true }),
});

const projectOf = async ({ split, files, title, element, component, componentName }) => {
  const project = copyOfCase('STUDIO_V3_SPLIT_CASE', 'studio-v3-split-');
  const design = join(project, '.ethlete/design');
  const [[key, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  const id = title.toLowerCase();
  const folder = join(design, id);
  await rename(join(design, key), folder);
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [id]: entry } }));
  for (const part of ['pages', 'elements', 'components', 'data', 'parts.json'])
    await rm(join(folder, part), { recursive: true, force: true });
  await writeAll(folder, {
    ...files,
    ...split,
    'product.json': JSON.stringify({ name: title }),
    [`components/${component}/${component}.json`]: JSON.stringify({ name: componentName, tag: 'div' }),
    'start/adopted.json': JSON.stringify({ startseite: 1 }),
    ...variantFiles(1, 'alt', split['pages/start/page.html']),
    'pages/start/changes.json': JSON.stringify({ settledAt: { [element]: 1 } }),
    [`pages/start/${element}-round-1/a.json`]: '{}',
  });

  return { project, folder, id };
};

for (const product of CASES) {
  const { title, element, component, next } = product;
  const heading = /<h1>(.*?)<\/h1>/u.exec(next)[1];

  test(
    `${title}: a section comment on a split page is answered by a whole-page round, and picking it leaves nothing old`,
    {
      timeout: 300_000,
    },
    async (t) => {
      const { project, folder, id } = await projectOf(product);
      const work = await mkdtemp(join(tmpdir(), 'studio-v3-split-work-'));
      const bin = join(work, 'bin');
      await mkdir(bin);
      await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
      await chmod(join(bin, 'claude'), 0o755);
      const cdpPort = await freePort();
      const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
        env: {
          ...process.env,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
          XDG_CONFIG_HOME: join(work, 'config'),
          CLAUDE_CONFIG_DIR: join(work, 'claude-config'),
          CODEX_HOME: join(work, 'codex-config'),
          FAKE_AGENT_PROJECT: project,
          STUDIO_V3_PROJECT: project,
          STUDIO_V3_PORT: '0',
          STUDIO_V3_RECORD: '',
        },
        stdio: 'ignore',
        detached: true,
      });
      t.after(async () => {
        await stopApp(app);
        await rm(work, { recursive: true, force: true });
        await rm(project, { recursive: true, force: true });
      });
      const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
      t.after(() => browser.close().catch(() => undefined));
      const page = await waitFor(
        async () =>
          browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
        'Studio window',
      );
      await page.setViewportSize({ width: 2400, height: 1400 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: new RegExp(title, 'u') })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const canvas = () => page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      const frame = (frameId) => canvas().locator(`[data-frame-id="${frameId}"][data-ready]`);
      await waitFor(() => canvas()?.locator(`[data-frame-id="page:desktop"][data-ready]`).count(), 'the split page');
      const section = frame('page:desktop').locator(`[data-section="${element}"]`).first();
      await waitFor(async () => (await section.boundingBox())?.height > 0, 'the section on the page');
      await page.evaluate(
        ({ id }) => {
          window.pickEvents = [];
          window.studioV3.onEvent((event) => window.pickEvents.push(event));
          window.studioV3.watchProduct({ key: id, productId: id });
        },
        { id },
      );
      const idle = async () => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await waitFor(async () => {
          const events = await page.evaluate(() => window.pickEvents.filter(({ type }) => type === 'busy'));

          return !events.at(-1)?.busy;
        }, 'the agent turns to end');
      };
      const windowShot = async (name) => {
        if (shotDir) await page.screenshot({ path: join(shotDir, `${title.toLowerCase()}-${name}.png`) });
      };
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      const box = await section.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + 40);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill(COMMENT);
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await page.getByRole('button', { name: '1 Kommentar senden' }).click();
      await idle();
      const [stored] = await readdir(join(folder, 'comments'));
      const comment = JSON.parse(await readFile(join(folder, 'comments', stored), 'utf8'));
      assert.equal(comment.sectionId, element);
      assert.equal(comment.afterPageRound, 1);
      const pin = page.locator(`[data-pin][title="${COMMENT}"]`);
      await waitFor(async () => (await pin.count()) > 0, 'the sent pin');
      await windowShot('1-sent');

      await writeAll(folder, variantFiles(2, 'neu', next));
      for (const device of DEVICES) await waitFor(() => frame(`r2:neu:${device}`).count(), `round 2 (${device})`);
      await waitFor(async () => (await pin.count()) === 0, 'the pin counts as answered');
      await windowShot('2-answered');

      await page.getByRole('button', { name: 'Bewegen (V)' }).click();
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const variant = await canvas().locator('[data-frame-box="r2:neu:desktop"]').boundingBox();
      await page.mouse.click(variant.x + variant.width / 2, variant.y + Math.min(variant.height / 2, 200));
      const zoom = () =>
        page
          .getByText(/^\d+%$/u)
          .first()
          .textContent();
      const chat = page.getByText('Die Startseite ist fertig.', { exact: true });
      const fitted = await zoom();
      await page.getByRole('button', { name: 'Verkleinern' }).click();
      await waitFor(async () => (await zoom()) !== fitted, 'the zoom of the person');
      const zoomBefore = await zoom();
      assert.equal(await chat.count(), 1);
      let navigations = 0;
      page.on('framenavigated', () => (navigations += 1));
      await page.evaluate(() => (window.keptByThePick = true));
      const canvasBox = await page.locator('iframe').boundingBox();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      const pickedAt = Date.now();
      const brightness = [];
      for (const after of SHOTS_AFTER_PICK_MS) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, pickedAt + after - Date.now())));
        const png = await page.screenshot();
        if (shotDir) await writeFile(join(shotDir, `${title.toLowerCase()}-pick-${after}ms.png`), png);
        brightness.push(Math.round((await luminanceOf(png, canvasBox)).mean));
      }
      await waitFor(
        async () =>
          (await readFile(join(folder, 'pages/start/page.html'), 'utf8')).includes(`studio-element-${element}`) &&
          (await readFile(join(folder, `elements/${element}/${element}.html`), 'utf8')).includes(heading),
        'the new page on disk',
      );
      for (const device of DEVICES)
        await waitFor(() => frame(`page:${device}`).locator('li').count(), `the new page on the canvas (${device})`);
      await windowShot('3-picked');
      assert.equal(navigations, 0, 'neither the window nor the canvas loads again');
      assert.equal(await page.evaluate(() => window.keptByThePick), true, 'the pick keeps the window');
      assert.deepEqual([await chat.count(), await zoom()], [1, zoomBefore], 'the pick keeps the chat and the zoom');
      assert.ok(Math.max(...brightness) < 80, `the canvas stays dark after the pick: ${brightness}`);
      const wholeWindow = await page.screenshot();
      for (const device of DEVICES) {
        const { mean, max } = await luminanceOf(
          wholeWindow,
          await canvas().locator(`[data-frame-box="page:${device}"]`).boundingBox(),
        );
        assert.ok(mean < 80 && max > 200, `the window shows the new page (${device}): ${mean}, ${max}`);
      }

      const left = async (dir) => readdir(join(folder, dir)).catch(() => []);
      assert.deepEqual(await left('elements'), [element]);
      assert.equal((await left('components')).includes(component), false, 'the old component is gone');
      const frameIds = await canvas()
        .locator('[data-frame-box]')
        .evaluateAll((boxes) => boxes.map((one) => one.getAttribute('data-frame-box')));
      assert.deepEqual(
        frameIds.sort(),
        ['page:desktop', 'page:phone'],
        'no old section round and no old variant shows',
      );
      assert.equal(await pin.count(), 0);
      if (!shotDir) return;
      for (const device of DEVICES) {
        const site = canvas().locator(`[data-frame-box="page:${device}"]`);
        await site.screenshot({ path: join(shotDir, `${title.toLowerCase()}-after-${device}.png`) });
      }
    },
  );
}
