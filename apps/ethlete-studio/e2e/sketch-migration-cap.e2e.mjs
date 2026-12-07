#!/usr/bin/env node
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { sketchFixtureCheckout } from './sketch-fixture.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const product = valueOf('--product', 'studio');
const target = valueOf('--sketch', 'pages/sketches');
const shot = valueOf('--shot');

process.env['DE_PORT'] ??= '4477';

const MIN_ROWS_HEIGHT = 200;
const MIGRATION_ENTRIES = 48;

const checkout = sketchFixtureCheckout(root, 'studio-sketch-migration-cap-e2e-', target);
const sketchFile = join(checkout, '.ethlete/design/studio/sketches', target.replace('/', '-'), 'sketch.json');
const sketch = JSON.parse(readFileSync(sketchFile, 'utf8'));

sketch.migration = Array.from({ length: MIGRATION_ENTRIES }, (_, index) => ({
  page: target,
  drawing: `drawing-${index + 1}`,
}));
writeFileSync(sketchFile, JSON.stringify(sketch));

const result = await withStudio(
  async ({ page, studioUrl }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto(studioUrl);
    await page.evaluate(
      ({ checkout, systemProduct, systemEntry }) => {
        localStorage.clear();
        localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, systemProduct, systemEntry }));
      },
      { checkout, systemProduct: product, systemEntry: `sketch:${target}` },
    );
    await page.goto(studioUrl);
    await page.waitForSelector('ethlete-sketches [data-sk-migration]', { timeout: 120_000 });
    await page.waitForSelector('ethlete-sketches [data-sk-frame]', { state: 'attached', timeout: 120_000 });
    await page.waitForTimeout(3000);
    if (shot) await page.screenshot({ path: shot });

    return page.evaluate(() => {
      const rows = document.querySelector('ethlete-sketches [data-sk-rows]')?.getBoundingClientRect();
      const migration = document.querySelector('ethlete-sketches [data-sk-migration]')?.getBoundingClientRect();
      const visibleFrames = [...document.querySelectorAll('ethlete-sketches [data-sk-frame]')].filter((frame) => {
        const box = frame.getBoundingClientRect();

        return !!rows && box.width > 0 && box.height > 0 && box.bottom > rows.top && box.top < rows.bottom;
      }).length;

      return { rowsHeight: rows?.height ?? 0, migrationHeight: migration?.height ?? 0, visibleFrames };
    });
  },
  { built, checkout },
);

rmSync(checkout, { recursive: true, force: true });

const ok = result.rowsHeight >= MIN_ROWS_HEIGHT && result.visibleFrames > 0;

console.log(
  `${ok ? 'PASS' : 'FAIL'}  ${target}: ${MIGRATION_ENTRIES} migration entries, list ${Math.round(result.migrationHeight)} px, canvas ${Math.round(result.rowsHeight)} px (min ${MIN_ROWS_HEIGHT}), ${result.visibleFrames} visible variant frame(s)`,
);
console.log(`\n${ok ? 1 : 0}/1 passed`);
process.exit(ok ? 0 : 1);
