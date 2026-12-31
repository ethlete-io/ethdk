import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const pageOf = (html) => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="padding: 24px">${html}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});
const PRODUCTS = {
  tischlerei: {
    files: pageOf(
      '<et-form-field etToggletip="In Zentimetern, ohne Rand und ohne Verschnitt an der längsten Kante gemessen" [etToggletipOpen]="true" style="width: 120px"><et-label>Holz</et-label><et-select placeholder="Eiche"><et-select-option value="Eiche">Eiche</et-select-option></et-select></et-form-field>',
    ),
  },
  lagerleitstand: {
    files: pageOf(
      '<et-form-field etToggletip="Wie auf dem Schein" [etToggletipOpen]="true" style="width: 180px"><et-input aria-label="Kennzeichen" /></et-form-field>',
    ),
  },
};

const linesIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].flatMap((frame) => {
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const table = frame.querySelector('[data-design-host]:not([inert]) [data-use-table]:not([data-use-stacked])');

    return [...(table?.querySelectorAll('[data-use-line]') ?? [])]
      .filter((line) => line.checkVisibility())
      .map((line) => ({
        frame: frame.dataset.frameBox,
        tops: [...line.querySelectorAll('[data-use-cell] [data-use], [data-use-cell][data-use]')]
          .filter((use) => use.checkVisibility())
          .map((use) => (use.getBoundingClientRect().top - line.getBoundingClientRect().top) / scale),
        panes: frame.querySelectorAll('[data-design-host]:not([inert]) .et-overlay-runtime-pane').length,
      }));
  });

for (const [name, { files }] of Object.entries(PRODUCTS))
  test(`${name}: the uses of one row stand at one height`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    let lines = [];
    await canvas()
      .locator('html')
      .evaluate((root) => root.style.setProperty('--et-floating-panel-enter-duration', '900ms'));
    await pick('Form field');
    await waitFor(
      async () => {
        lines = await canvas()
          .evaluate(linesIn)
          .catch(() => []);

        return lines.some(({ tops }) => tops.length >= 4) && lines.every(({ panes }) => panes);
      },
      'the table with its panes',
      30_000,
    );
    await page.waitForTimeout(2500);
    lines = await canvas().evaluate(linesIn);
    await shot(`${name}-rows`);
    for (const { tops, frame } of lines) assert.ok(Math.max(...tops) - Math.min(...tops) < 1, `${frame}: ${tops}`);
  });
