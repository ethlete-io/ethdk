import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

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

/** One pass is one question for the marks; its answers can reach the canvas over many frames, in the order they are sent. */
const COUNT_FORCINGS = `(() => {
  const { webContents } = require('electron');
  globalThis.forcings = [];
  for (const { debugger: client } of webContents.getAllWebContents()) {
    const { sendCommand } = client;
    client.sendCommand = function (method, params, sessionId) {
      if (method === 'DOM.querySelectorAll' && params.selector === '[data-studio-force]') globalThis.forcings.push(0);
      if (method === 'DOM.setAttributeValue') globalThis.forcings[globalThis.forcings.length - 1]++;
      return sendCommand.call(this, method, params, sessionId);
    };
  }
})()`;

for (const [name, { html, row }] of Object.entries(PRODUCTS))
  test(`${name}: opening a component looks at a drawing only for what changed in it`, async (t) => {
    const inspect = await freePort();
    const { canvas, page, pick, shot, output } = await openProduct(t, pageOf(html), { args: [`--inspect=${inspect}`] });
    await waitFor(() => canvas().locator('[data-frame-box] [data-section="probe"]').count(), 'the page');
    const partsIn = (log) => new Set(output().match(new RegExp(`(?<=${log} \\{"part":")[^"]+`, 'gu')));
    // Ordering: a comparison that still runs forces states too, and a component opened before its own ends gets its drawings in two steps.
    await waitFor(
      () => partsIn('sdk-pairs').size && partsIn('sdk-alike').isSubsetOf(partsIn('sdk-pairs')),
      'the end of all comparisons',
      120_000,
    );
    await inMain(inspect, COUNT_FORCINGS);
    await canvas().evaluate(() => {
      const counts = (window.counts = { looked: 0, rests: 0, wide: 0, passes: 0, sized: 0, forced: [], alone: [] });
      new MutationObserver((changes) => {
        if (document.querySelector('[data-frame-box^="drawing-"]')) return;
        for (const { target } of changes) counts.forced.push(target.closest('[data-frame-id]')?.dataset.frameId);
      }).observe(document, { subtree: true, attributeFilter: ['data-studio-forced'] });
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
        counts.alone.push(this.frameKey());
        takeOwnWidth.apply(this, args);
      };
    });

    await pick(row);
    const drawings = () => canvas().locator('[data-frame-box^="drawing-"]').count();
    await waitFor(drawings, 'the drawings');
    await page.waitForTimeout(4000);
    const frames = await drawings();
    const { looked, rests, wide, passes, sized, forced } = await canvas().evaluate(() => window.counts);
    const sent = JSON.parse(await inMain(inspect, 'JSON.stringify(globalThis.forcings)'));
    const forcings = sent.map((elements) => [...new Set(forced.splice(0, elements))]).filter((one) => one.length);
    const known = new Set();
    const firsts = forcings.filter((one) => one.filter((id) => !known.has(id) && known.add(id)).length);
    const mostOften = Math.max(...[...known].map((id) => forcings.filter((one) => one.includes(id)).length));
    await shot(`${name}-open`);
    t.diagnostic(
      `${frames} drawings: ${rests} rests (${wide} of the whole canvas) look at ${looked} animations, ${passes} times shown alone, ${sized} titles sized, passes force the states of ${forcings.map((one) => one.length).join(' + ')} drawings`,
    );
    assert.ok(rests && passes && sized, 'the counts work');
    assert.equal(wide, 0, 'a change of one drawing does not look at the animations of all');
    assert.ok(passes <= frames * 2, `${frames} drawings are shown alone ${passes} times`);
    assert.equal(firsts.length, 1, 'the drawings get their states in the same pass, before they are shown');
    assert.ok(mostOften <= 2, `a drawing that changed late is forced ${mostOften} times`);
    assert.ok(sized <= frames * 2, `the titles of ${frames} drawings are sized ${sized} times`);

    for (const turn of ['first', 'second']) {
      await canvas().evaluate(() => window.counts.alone.splice(0));
      await openPrototype({ page, canvas: canvas() });
      await leavePrototype({ page, canvas: canvas() });
      await page.waitForTimeout(1000);
      const alone = await canvas().evaluate(() => window.counts.alone.splice(0));
      assert.ok(alone.length, 'the prototype is shown alone, so the count works');
      const again = alone.filter((key) => key.includes('drawing-'));
      assert.deepEqual(again, [], `the ${turn} switch shows drawings again that did not change`);
    }

    await canvas().evaluate(() => {
      window.atRest = [];
      const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        get() {
          const width = get.call(this);
          const rests = this.closest('[data-kept]');
          if (rests && width) window.atRest.push(rests.dataset.frameKey);

          return width;
        },
      });
    });
    await pageRowIn(page, 'Startseite').first().click();
    await page.waitForTimeout(3000);
    await canvas().evaluate(() => window.atRest.splice(0));
    for (const turn of ['first', 'second']) {
      await openPrototype({ page, canvas: canvas() });
      assert.equal(await canvas().locator('[data-kept][data-frame-key*="drawing-"]').count(), frames, 'all rest');
      await leavePrototype({ page, canvas: canvas() });
      await page.waitForTimeout(1000);
      const atRest = await canvas().evaluate(() => window.atRest.splice(0));
      assert.deepEqual(
        [...new Set(atRest)],
        [],
        `the ${turn} switch lays out drawings at rest, ${atRest.length} reads`,
      );
    }
  });
