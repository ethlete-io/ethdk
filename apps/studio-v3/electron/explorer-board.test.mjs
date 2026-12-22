import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { launchCanvasApp } from './fixtures/canvas-app.mjs';
import { splitCopyOfCase } from './fixtures/split-explorer-case.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';

const project = await splitCopyOfCase('STUDIO_V3_EXPLORER_CASE', 'studio-v3-explorer-board-');
after(() => rmSync(project, { recursive: true, force: true }));
const shotDir = process.env['STUDIO_V3_EXPLORER_SHOTS'];
const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'the explorer lists Teile, Bilder and Daten: a group click opens its board view, an item click selects it',
  { timeout: 240_000 },
  async () => {
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: { ...process.env, STUDIO_V3_PROJECT: project, STUDIO_V3_PORT: String(port) },
      stdio: 'ignore',
      detached: true,
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    const errors = [];
    try {
      const page = await waitFor(
        async () =>
          browser
            .contexts()
            .flatMap((context) => context.pages())
            .find((candidate) => candidate.url().startsWith('http')),
        'Studio window',
      );
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /tomflix/i })
        .first()
        .click();
      const explorer = page.getByRole('navigation', { name: 'Explorer' });
      await explorer.locator('[data-board-group="bilder"]').waitFor({ timeout: 60_000 });
      assert.deepEqual(
        await explorer
          .locator('[data-board-group]')
          .evaluateAll((nodes) => nodes.map((node) => node.textContent.trim())),
        ['Teile', 'Bilder', 'Daten'],
      );
      assert.equal(
        await page.getByRole('button', { name: 'Teile', exact: true }).count(),
        1,
        'only the group head is left',
      );
      assert.equal(await page.locator('[data-part-board]').count(), 0);
      if (shotDir) {
        await page.setViewportSize({ width: 1440, height: 1400 });
        await page.screenshot({ path: `${shotDir}/v3-b1875-explorer.png` });
        await page.setViewportSize({ width: 1440, height: 900 });
      }

      const header = () =>
        page
          .locator('[data-canvas-header]')
          .innerText()
          .then((text) => text.replace(/\s+/g, ' ').trim());
      await explorer.locator('[data-board-group="bilder"]').click();
      await page.locator('[data-image-list]').waitFor();
      assert.equal(await header(), 'Tomflix / Bilder');
      assert.equal(await page.locator('[data-board-part]').count(), 0);
      assert.equal(await page.locator('[data-image-entry]').count(), 7);
      if (shotDir) await page.screenshot({ path: `${shotDir}/v3-b1875-bilder.png` });

      await explorer.getByRole('tree', { name: 'Bilder' }).getByText('Szenenbild einer Serie', { exact: true }).click();
      await page.locator('[data-image-entry="serie-szenenbild"][aria-current="true"]').waitFor();
      assert.equal(await header(), 'Tomflix / Bilder / Szenenbild einer Serie');
      assert.equal(await page.locator('[aria-current="true"][data-image-entry]').count(), 1);

      await explorer.locator('[data-board-group="daten"]').click();
      await page.locator('[data-data-list]').waitFor();
      await page.locator('[data-data-cell]').first().waitFor();
      assert.equal(await page.locator('[data-image-list]').count(), 0);
      await explorer.getByRole('tree', { name: 'Daten' }).getByText('Highlights', { exact: true }).click();
      await page.locator('[data-data-entry="highlights"][aria-current="true"]').waitFor();
      assert.equal(await header(), 'Tomflix / Daten / Highlights');

      await explorer.locator('[data-board-group="teile"]').click();
      await page.locator('[data-board-part]').first().waitFor();
      await explorer.getByRole('tree', { name: 'Teile' }).getByText('Cover-Karte', { exact: true }).click();
      await page.locator('[data-board-part="karte-cover"][aria-current="true"]').waitFor();
      assert.equal(await header(), 'Tomflix / Teile / Cover-Karte');

      await explorer.getByText('Startseite', { exact: true }).first().click();
      await page.locator('[data-part-board]').waitFor({ state: 'detached' });
      assert.match(await header(), /^Tomflix \/ Startseite/);

      await page.getByRole('button', { name: 'Neues Produkt' }).click();
      await page.getByRole('textbox', { name: 'Nachricht an den Agent' }).fill('Hallo');
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await new Promise((resolve) => setTimeout(resolve, 1500));
      assert.deepEqual(errors, [], 'a full flow logs no console error');
    } finally {
      await browser.close().catch(() => null);
      await stopApp(app);
    }
  },
);

test('a split-page data usage opens its page from the data board', { timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-data-usage-'));
  const project = join(dir, 'project');
  await cp(new URL('./fixtures/video-logo-project', import.meta.url), project, { recursive: true });
  const product = join(project, '.ethlete', 'design', 'product-a');
  const start = join(product, 'pages', 'start');
  const data = join(product, 'data');
  await mkdir(data, { recursive: true });
  writeSplitSections(product, [
    {
      id: 'list',
      name: 'list',
      html: '<main><h1>Titelliste</h1><studio-repeat set="titles"><p><studio-field name="title"></studio-field></p></studio-repeat></main>',
      css: '',
    },
  ]);
  await writeFile(join(start, 'page.component.ts'), 'export class Seite {}');
  await writeFile(
    join(data, 'titles.json'),
    JSON.stringify({ name: 'Titel', fields: { title: 'Titel' }, rows: [{ title: 'Erster Titel' }] }),
  );

  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.getByRole('option', { name: 'Product A' }).click();
  await page.getByRole('navigation', { name: 'Explorer' }).locator('[data-board-group="daten"]').click();
  await page.getByRole('button', { name: 'Startseite · list' }).click();

  await page.locator('[data-part-board]').waitFor({ state: 'detached', timeout: 5_000 });
  const header = page.locator('[data-canvas-header]');
  assert.match((await header.innerText()).replace(/\s+/gu, ' '), /\/ Startseite/u);
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  await waitFor(() => canvas()?.getByRole('heading', { name: 'Titelliste' }).count(), 'the start page on the canvas');
  if (shotDir) await page.screenshot({ path: join(shotDir, 'data-usage-page.png') });
});
