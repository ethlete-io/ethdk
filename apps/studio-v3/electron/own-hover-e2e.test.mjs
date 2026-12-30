import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const REST = 'rgb(240, 243, 250)';
const HOVERED = 'rgb(255, 236, 170)';
const PRESSED = 'rgb(150, 90, 30)';

const PRODUCTS = {
  club: {
    part: 'Spiel',
    selector: 'article',
    files: {
      ...CLUB,
      'components/spiel/spiel.css': `${CLUB['components/spiel/spiel.css']} :host(:hover) { background: ${HOVERED}; }`,
    },
    columns: ['Default', 'Hover'],
    looks: { rest: REST, ':hover': HOVERED },
  },
  shop: {
    part: 'Sorte',
    selector: 'li .preis',
    files: {
      ...SHOP,
      'components/sorte/sorte.html':
        '<b>{{ name() }}</b><span class="preis">{{ preis() }} Euro</span>@if (knapp()) {<i>Fast weg</i>}',
      'components/sorte/sorte.css': `${SHOP['components/sorte/sorte.css']} .preis { padding: 8px; background: ${REST}; &:hover { background: ${HOVERED}; } &:active { background: ${PRESSED}; } }`,
      'components/sorte/sorte.component.ts':
        'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); public knapp = input(false); }',
    },
    columns: ['Default', 'Hover', 'Active'],
    looks: { rest: REST, ':hover': HOVERED, ':hover:active': PRESSED },
  },
};

const tableIn = (canvas, selector) =>
  canvas()
    .locator('[data-frame-box*="-use-inputs-"]')
    .first()
    .evaluate((box, wanted) => {
      const table = [...box.querySelectorAll('[data-use-table]')].findLast((one) =>
        one.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      );
      if (!table) return null;
      const seen = (query) => [...table.querySelectorAll(query)].filter((one) => one.checkVisibility());

      return {
        columns: table.hasAttribute('data-use-stacked')
          ? [...new Set(seen('[data-use-cell-title]').map((one) => one.textContent.replace(/^.* · /su, '')))]
          : seen('th[scope="col"]').map((one) => one.textContent),
        looks: Object.fromEntries(
          seen('td[data-use-column]').map((cell) => [
            cell.dataset.useColumn,
            getComputedStyle(cell.querySelector(wanted)).backgroundColor,
          ]),
        ),
      };
    }, selector)
    .catch(() => null);

for (const [name, { part, selector, files, columns, looks }] of Object.entries(PRODUCTS))
  test(
    `${name}: a component that is no control shows each state of the browser it has a look for`,
    {
      timeout: 300_000,
    },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const screen = await openPrototype({ page, canvas: canvas() });
      const onPage = screen.locator(selector).first();
      const colorOnPage = () => onPage.evaluate((one) => getComputedStyle(one).backgroundColor);
      assert.equal(await colorOnPage(), REST);
      await onPage.hover();
      await waitFor(async () => (await colorOnPage()) === HOVERED, 'the look under a real pointer on the page', 20_000);
      await leavePrototype({ page, canvas: canvas() });
      await page.mouse.move(2, 2);

      await pick(part);
      await waitFor(
        async () => isDeepStrictEqual(await tableIn(canvas, selector), { columns, looks }),
        'the table',
        60_000,
      ).catch(() => undefined);
      await page.waitForTimeout(3000);
      await shot(`own-hover-${name}`);
      assert.deepEqual(await tableIn(canvas, selector), { columns, looks });
    },
  );
