import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const pageOf = (html) => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="padding: 24px"><a href="#" class="davor">Davor</a>${html}<et-skeleton><et-skeleton-item style="width: 90px; height: 20px" /></et-skeleton></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});
const PRODUCTS = {
  tischlerei: {
    files: pageOf(
      `<et-form-field style="width: 180px"><et-select aria-label="Holz" placeholder="Holz"><et-select-option value="Eiche">Eiche</et-select-option><et-select-option value="Buche">Buche</et-select-option></et-select></et-form-field>`,
    ),
    part: 'Select',
  },
  lagerleitstand: {
    files: pageOf('<et-form-field style="width: 320px"><et-input aria-label="Kennzeichen" /></et-form-field>'),
    part: 'Input',
  },
};

const lookOf = (frame) => {
  const { borderTopColor, boxShadow, backgroundColor } = getComputedStyle(frame);

  return { borderTopColor, boxShadow, backgroundColor };
};
const rowsIn = () =>
  [...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')].flatMap((site) => {
    const drawing = site.querySelector('[data-design-host]:not([inert]) [data-drawing]');

    return [...(drawing?.querySelectorAll('[data-use-row]') ?? [])]
      .filter((row) => row.checkVisibility())
      .map((row) => ({
        title: [...row.querySelectorAll('[data-use-title]')].find((one) => one.checkVisibility())?.textContent ?? '',
        hovered: !!row.querySelector('[data-use]:hover, [data-use] :hover'),
      }));
  });

for (const [name, { files, part }] of Object.entries(PRODUCTS))
  test(`${name}: an SDK component shows hover, focus and active as on its page, one without a control shows none`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    const shell = '.et-form-field-control-frame';
    const prototype = page.getByRole('button', { name: 'Prototyp', exact: true });
    const screen = canvas().locator('[data-screen]');
    const field = screen.locator(shell).first();
    await prototype.click();
    await waitFor(() => field.isVisible(), 'the page', 20_000);
    await page.waitForTimeout(1200);
    const settled = async () => {
      await page.waitForTimeout(800);

      return field.evaluate(lookOf);
    };
    const real = {};
    await screen.locator('.davor').hover();
    real.Default = await settled();
    await field.hover();
    real.Hover = await settled();
    await page.mouse.down();
    real.Active = await settled();
    await page.mouse.up();
    // Order: an Escape with nothing open on the page ends the prototype.
    if (await canvas().locator('.et-overlay-runtime-pane').count()) await page.keyboard.press('Escape');
    await screen.locator('.davor').hover();
    await screen.locator('.davor').focus();
    await page.keyboard.press('Tab');
    real.Focus = await settled();
    await prototype.click();
    await waitFor(async () => !(await screen.isVisible()), 'the canvas');

    let rows = [];
    const read = async (isReached, what) =>
      waitFor(async () => {
        rows = await canvas()
          .evaluate(rowsIn)
          .catch(() => []);

        return isReached();
      }, what);
    await pick(part);
    await read(() => rows[1]?.title === 'Hover' && rows[1].hovered, 'the hovered row');
    await page.waitForTimeout(1500);
    await shot(`${name}-states`);
    const drawn = await canvas()
      .locator('[data-design-host]:not([inert]) [data-use-row]')
      .evaluateAll((all, frame) => {
        const looks = all.slice(0, 4).map((row) => {
          const { borderTopColor, boxShadow, backgroundColor } = getComputedStyle(row.querySelector(frame));

          return [row.querySelector('[data-use-title]').textContent, { borderTopColor, boxShadow, backgroundColor }];
        });

        return Object.fromEntries(looks);
      }, shell);
    assert.notDeepEqual(real.Hover, real.Default);
    assert.notDeepEqual(real.Focus, real.Hover);
    assert.deepEqual(drawn, real);

    await pick('Skeleton');
    await read(() => rows.length && !rows.some(({ title }) => title === 'Hover'), 'the skeleton');
    await page.waitForTimeout(1000);
    rows = await canvas().evaluate(rowsIn);
    await shot(`${name}-without-control`);
    assert.deepEqual(
      rows.filter(({ title, hovered }) => hovered || ['Hover', 'Focus', 'Active'].includes(title)),
      [],
    );
  });
