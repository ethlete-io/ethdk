import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import { designRootOf, notesOf, sketchDirOf } from '../server/sketch-actions.mts';

const gridCase = 'a page round shows every direction in every product width, a note keeps its width';
const oneWidthCase = 'a product with one width keeps the flat row';
const { values } = parseArgs({ options: { case: { type: 'string' }, workers: { type: 'string' } } });
if (values.case && ![gridCase, oneWidthCase].includes(values.case))
  throw new Error(`Unknown Flow 05 case: ${values.case}`);

const widths = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
const note = 'Am Telefon die Suche nach oben.';

const seedPage = (designRoot, product) => {
  const sketch = 'pages-start';
  const dir = sketchDirOf(designRoot, product, sketch);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/start',
      status: 'in progress',
      rounds: [{ key: 'r1', title: 'Runde 1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
    }),
  );
  for (const key of ['a', 'b', 'c']) {
    mkdirSync(join(dir, key), { recursive: true });
    writeFileSync(
      join(dir, key, 'direction.component.ts'),
      `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-pages-start-${key}',
  template: '<main class="start"><h1>Start ${key}</h1></main>',
  styles: '.start { display: block; height: 1200px; } @container (min-width: 800px) { .start { height: 1300px; } }',
})
export default class StartPage {}
`,
    );
  }
};

const seed = (project, product, presets) => {
  const designRoot = designRootOf(project);
  seedPage(designRoot, product);
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components', presets } } }),
  );
  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
  writeFileSync(join(sdk, 'package.json'), '{}');
  writeFileSync(join(sdk, 'fesm2022', 'ethlete-components.mjs'), '');
  return designRoot;
};

const openPage = async (page, base) => {
  await page.goto(base);
  await page.locator('nav button[aria-label="pages/start"]').click();
  await page.locator('[data-round="r1"] [data-sk-frame]').first().waitFor();
};

const playGrid = async (page, base, designRoot) => {
  await openPage(page, base);
  const grid = page.locator('[data-round="r1"] [data-round-grid]');
  await expect(grid.locator('[data-grid-col]'), 'one header row with both widths').toHaveText([
    'phone 390 x 844',
    'desktop 1440 x 900',
  ]);
  const rows = grid.locator('[data-grid-row]');
  await expect(rows, 'one row per direction').toHaveCount(3);

  for (const key of ['a', 'b', 'c'])
    for (const [name, { width, height }] of Object.entries(widths)) {
      const cell = grid.locator(`[data-grid-row="${key}"] et-direction-cell[data-width="${name}"]`);
      const frame = cell.locator('[data-sk-frame]');
      await frame.locator('main').waitFor();
      const box = await frame.boundingBox();
      assert.equal(Math.round(box?.width ?? 0), width, `${key} at ${name}: the frame is ${width} px wide`);
      const line = await frame.locator('[data-screen-end]').evaluate((element) => element.offsetTop);
      assert.ok(Math.abs(line - height) <= 1, `${key} at ${name}: the screen end sits at ${height}, got ${line}`);
      assert.ok((box?.height ?? 0) > height, `${key} at ${name}: the page keeps rendering below the screen end`);
      const drawn = await frame.locator('main').evaluate((element) => element.getBoundingClientRect().height);
      assert.equal(drawn, width >= 800 ? 1300 : 1200, `${key} at ${name}: the @container rule sees the cell width`);
    }

  const phoneB = grid.locator('[data-grid-row="b"] et-direction-cell[data-width="phone"]');
  await phoneB.getByRole('button', { name: 'Notiz zur Richtung' }).click();
  await phoneB.locator('[data-note-field]').fill(note);
  await phoneB.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(phoneB.locator('[data-note]'), 'the note shows in (b, phone)').toHaveText(note);
  await expect(grid.locator('[data-note]'), 'the note shows in no other cell or row').toHaveCount(1);
  assert.equal(notesOf(designRoot, 'tomflix').find((entry) => entry.note.text === note)?.note.width, 'phone');
};

const playOneWidth = async (page, base) => {
  await openPage(page, base);
  await page.locator('[data-round="r1"] et-direction-cell').first().waitFor();
  await expect(page.locator('[data-round-grid]'), 'no grid for one width').toHaveCount(0);
  await expect(page.locator('[data-round="r1"] et-direction-cell'), 'the flat row keeps three cells').toHaveCount(3);
  await expect(page.locator('[data-round="r1"] [data-screen-end]')).toHaveCount(0);
};

const runs = [
  ...(!values.case || values.case === gridCase
    ? [{ name: gridCase, product: 'tomflix', presets: widths, play: playGrid }]
    : []),
  ...(!values.case || values.case === oneWidthCase
    ? [{ name: oneWidthCase, product: 'farn', presets: { desktop: widths.desktop }, play: playOneWidth }]
    : []),
];

process.env['STUDIO_V2_SDK'] = '';
process.env['STUDIO_V2_WATCH'] = 'project';
const browser = await chromium.launch();
try {
  for (const run of runs) {
    const project = mkdtempSync(join(tmpdir(), 'studio-v2-flow05-'));
    let server;
    try {
      const designRoot = seed(project, run.product, run.presets);
      process.env['STUDIO_V2_PROJECT'] = project;
      server = await createServer({
        configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
        server: { host: '127.0.0.1', port: 0 },
      });
      await server.listen();
      const page = await browser.newPage({ viewport: { width: 2400, height: 1200 }, locale: 'de-DE' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await run.play(page, `http://127.0.0.1:${server.httpServer.address().port}/`, designRoot);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS ${run.name}`);
    } finally {
      await server?.close();
      rmSync(project, { recursive: true, force: true });
    }
  }
} finally {
  await browser.close();
}
