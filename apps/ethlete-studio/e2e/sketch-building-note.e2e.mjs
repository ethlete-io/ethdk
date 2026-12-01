#!/usr/bin/env node
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { withStudio } from '../../../tools/scripts/verify-studio-headless.mjs';
import { sketchFixtureCheckout } from './sketch-fixture.mjs';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const valueOf = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const built = args.includes('--built') ? resolve(valueOf('--built')) : undefined;
const product = valueOf('--product', 'studio');
const target = valueOf('--sketch', 'pages/sketches');
const shots = valueOf('--shots', undefined);

process.env['DE_PORT'] ??= '4478';

const NOTE =
  'Schneedecke wird beim Wechsel in busy abgeschüttelt, Brocken fliegen weg und fallen, danach läuft nur noch der Loop ohne Start und Ende';

const checkout = sketchFixtureCheckout(root, 'studio-sketch-building-note-e2e-', target);
const folder = join(checkout, '.ethlete/design/studio/sketches', target.replace('/', '-'));
cpSync(join(folder, 'a'), join(folder, 'c'), { recursive: true });
const sketchJson = join(folder, 'sketch.json');
const sketch = JSON.parse(readFileSync(sketchJson, 'utf8'));
sketch.status = 'in progress';
sketch.variantInfo.c = { authors: ['sketch-fixture'], round: 'r1', note: `c: ${NOTE}` };
writeFileSync(sketchJson, JSON.stringify(sketch));
if (shots) mkdirSync(shots, { recursive: true });

const result = await withStudio(
  async ({ page, studioUrl }) => {
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.goto(studioUrl);
    await page.evaluate(
      ({ checkout, systemProduct, systemEntry }) => {
        localStorage.clear();
        localStorage.setItem('ethlete-studio.call-view', JSON.stringify({ checkout, systemProduct, systemEntry }));
      },
      { checkout, systemProduct: product, systemEntry: `sketch:${target}` },
    );
    await page.goto(studioUrl);
    await page.waitForSelector('[data-sk-building-row="c"]', { timeout: 60000 });
    if (shots) await page.screenshot({ path: join(shots, 'building-note-long.png') });

    return page.evaluate((note) => {
      const row = document.querySelector('[data-sk-building-row="c"]');
      const noteEl = row.querySelector('[data-sk-building-note]');

      if (!noteEl) return { text: '', whole: false, lines: 0, clipped: true, letters: 0 };

      const lineHeight = parseFloat(getComputedStyle(noteEl).lineHeight);

      return {
        text: noteEl.textContent.trim(),
        whole: noteEl.textContent.trim() === note,
        lines: Math.round(noteEl.getBoundingClientRect().height / lineHeight),
        clipped: noteEl.scrollWidth > noteEl.clientWidth || getComputedStyle(noteEl).textOverflow === 'ellipsis',
        letters:
          [...row.children].filter((el) => el.textContent.trim() === 'c').length +
          (/^c\s*:/.test(noteEl.textContent.trim()) ? 1 : 0),
      };
    }, NOTE);
  },
  { built, checkout },
);

const ok = result.whole && result.lines > 1 && !result.clipped && result.letters === 1;

console.log(
  `${ok ? 'PASS' : 'FAIL'}  ${target}: note whole ${result.whole}, ${result.lines} lines, clipped ${result.clipped}, letter ${result.letters}x`,
);
console.log(`\n${ok ? 1 : 0}/1 passed`);
process.exit(ok ? 0 : 1);
