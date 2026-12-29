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
const selectOf = (label, options) =>
  `<et-form-field style="width: 180px"><et-select aria-label="${label}" placeholder="${label}">${options
    .map((one) => `<et-select-option value="${one}">${one}</et-select-option>`)
    .join('')}</et-select></et-form-field>`;
const PRODUCTS = {
  tischlerei: {
    html: `<h1>Anfrage</h1>${selectOf('Holz', ['Eiche', 'Buche', 'Esche', 'Ahorn', 'Kiefer', 'Fichte', 'Tanne', 'Ulme'])}`,
    row: 'Form field',
    drawing: 'drawing-sdk-forms/form-field-states',
    sized: '.et-form-field-shell',
  },
  lagerleitstand: {
    html: `<div style="display: grid; grid-template-columns: 1fr 1fr"><p>Tor 4 ist frei</p><button et-button type="button">Freigeben</button></div>${selectOf('Zone', ['Nord', 'Ost', 'Rampe'])}`,
    row: 'Button',
    drawing: 'drawing-sdk-button-filled',
    sized: '.et-button',
  },
};

for (const [name, { html, row, drawing, sized }] of Object.entries(PRODUCTS))
  test(`${name}: the timers of the drawings do not check the whole canvas each on their own, and a tried size shows`, async (t) => {
    const { canvas, page, pick, shot } = await openProduct(t, pageOf(html));
    const heights = () =>
      canvas()
        .locator(`[data-frame-box^="${drawing}"]`)
        .first()
        .locator(`[data-drawing] ${sized}`)
        .evaluateAll((shells) => shells.filter((one) => !one.closest('[inert]')).map((one) => one.offsetHeight));
    await waitFor(() => canvas().locator('[data-frame-box] .et-form-field-shell').count(), 'the page');
    await page.waitForTimeout(1500);
    await canvas().evaluate(() => {
      const root = [...document.querySelectorAll('*')].find((one) => window.ng.getComponent(one)?.appRef);
      const { appRef } = window.ng.getComponent(root);
      const tick = appRef._tick;
      window.checks = { empty: 0, drawing: 0 };
      appRef._tick = function () {
        window.checks[this.dirtyFlags ? 'drawing' : 'empty']++;
        tick.call(this);
      };
    });

    await pick(row);
    const before = await waitFor(async () => {
      const seen = await heights();

      return seen.length && seen;
    }, 'the first drawing');
    await page.locator('[data-section-stack="eingaben"] [data-input-field="size"] et-select').click();
    await page
      .locator('et-select-option')
      .filter({ visible: true, hasText: /^\s*Lg\s*$/u })
      .click();
    await waitFor(async () => {
      const seen = await heights();

      return seen.length === before.length && seen.every((height, at) => height > before[at]);
    }, 'the tried size in every row of the first drawing');
    const { empty, drawing: drawn } = await canvas().evaluate(() => window.checks);
    await shot(`${name}-tried`);
    t.diagnostic(`${empty} empty checks, ${drawn} that draw`);
    assert.ok(drawn > 0, 'the count works');
    assert.ok(empty * 4 < drawn, `${empty} checks with nothing to draw, ${drawn} that draw`);
  });
