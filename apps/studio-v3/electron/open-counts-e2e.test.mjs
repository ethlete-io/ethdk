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
    html: '<h1>Anfrage</h1><p>Holz und Maß</p><button et-button type="button">Senden</button>',
    row: 'Button',
  },
  lagerleitstand: {
    html: `<div style="display: grid; grid-template-columns: 1fr 1fr"><p>Tor 4 ist frei</p><et-form-field style="width: 180px"><et-select aria-label="Zone" placeholder="Zone"><et-select-option value="nord">Nord</et-select-option><et-select-option value="ost">Ost</et-select-option></et-select></et-form-field></div>`,
    row: 'Form field',
  },
};

for (const [name, { html, row }] of Object.entries(PRODUCTS))
  test(`${name}: opening a component looks at a drawing only for what changed in it`, async (t) => {
    const { canvas, page, pick, shot } = await openProduct(t, pageOf(html));
    await waitFor(() => canvas().locator('[data-frame-box] [data-section="probe"]').count(), 'the page');
    await page.waitForTimeout(1500);
    await canvas().evaluate(() => {
      const counts = (window.counts = { looked: 0, rests: 0, wide: 0, passes: 0, sized: 0 });
      const { getAnimations } = Element.prototype;
      Element.prototype.getAnimations = function (options) {
        const found = getAnimations.call(this, options);
        if (new Error().stack.includes('frame-rest')) {
          counts.rests++;
          counts.looked += found.length;
          if (!this.closest('[data-frame-key]')) counts.wide++;
        }

        return found;
      };
      const { removeProperty } = CSSStyleDeclaration.prototype;
      CSSStyleDeclaration.prototype.removeProperty = function (property) {
        if (property === '--studio-table-title-size') counts.sized++;

        return removeProperty.call(this, property);
      };
      const { prototype } = [...document.querySelectorAll('*')]
        .map((one) => window.ng.getComponent(one)?.constructor)
        .find((type) => type?.prototype.showAlone);
      const { takeOwnWidth } = prototype;
      prototype.takeOwnWidth = function (...args) {
        counts.passes++;
        takeOwnWidth.apply(this, args);
      };
    });

    await pick(row);
    const drawings = () => canvas().locator('[data-frame-box^="drawing-"]').count();
    await waitFor(drawings, 'the drawings');
    await page.waitForTimeout(4000);
    const frames = await drawings();
    const { looked, rests, wide, passes, sized } = await canvas().evaluate(() => window.counts);
    await shot(`${name}-open`);
    t.diagnostic(
      `${frames} drawings: ${rests} rests (${wide} of the whole canvas) look at ${looked} animations, ${passes} times shown alone, ${sized} titles sized`,
    );
    assert.ok(rests && passes && sized, 'the counts work');
    assert.equal(wide, 0, 'a change of one drawing does not look at the animations of all');
    assert.ok(passes <= frames * 2, `${frames} drawings are shown alone ${passes} times`);
    assert.ok(sized <= frames * 2, `the titles of ${frames} drawings are sized ${sized} times`);
  });
