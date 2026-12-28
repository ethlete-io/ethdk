import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const STATES = [null, ':hover', ':focus-visible', ':active'];
const PRODUCTS = {
  tischlerei: 'Anfragen',
  lagerleitstand: 'Tor freigeben',
};
const cellsOf = (text) =>
  STATES.map((state) => `<button et-button type="button"${state ? ` data-when="${state}"` : ''}>${text}</button>`);

const filesOf = (text) => ({
  'pages/start/page.html':
    '<section data-section="liste" data-name="Liste"><div studio-component-zeile></div></section>',
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
  'components/zeile/zeile.html': `<p>${text}</p>`,
  'components/zeile/zeile.component.ts': 'export class Zeile {}',
  'components/zeile/zeile.drawings.html': `<div data-drawing="Alle" style="display: flex; gap: 24px; width: 900px; padding: 24px">${cellsOf(text).join('')}</div>`,
});

/** Runs in the canvas: the states and the look of each button of the shown drawing. */
const looks = () =>
  [...document.querySelectorAll('[data-frame-id^="drawing-zeile-alle"] [data-studio-alone] button')]
    .filter((one) => !one.closest('[style*="opacity: 0"]'))
    .map((one) => ({
      states: ['hover', 'focus-visible', 'active'].filter((state) => one.matches(`:${state}`)).join(' '),
      look: ['backgroundColor', 'outlineStyle', 'boxShadow'].map((key) => getComputedStyle(one)[key]).join(' '),
    }));

for (const [name, text] of Object.entries(PRODUCTS))
  test(`${name}: one drawing shows several elements at the same time, each in its own browser state`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, filesOf(text));
    await pick('Zeile');
    let last;
    await waitFor(async () => {
      last = await canvas()
        .evaluate(looks)
        .catch(() => []);

      return last.map(({ states }) => states).join() === ',hover,focus-visible,active';
    }, 'a state on each button').catch((error) => {
      throw new Error(`${error.message} ${JSON.stringify(last)}`);
    });
    await page.waitForTimeout(500);
    last = await canvas().evaluate(looks);
    await shot(`${name}-many-states`);
    assert.equal(new Set(last.map(({ look }) => look)).size, STATES.length, JSON.stringify(last));
  });
