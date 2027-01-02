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

const LOOK = ['backgroundColor', 'color', 'borderTopColor', 'boxShadow', 'outline'];
const styleOf = (element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element)[name]]));

const tablesIn = ({ frame, names }) =>
  [...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')].flatMap((site) => {
    const table = site.querySelector('[data-design-host]:not([inert]) [data-use-table]');
    if (!table) return [];
    const stacked = table.hasAttribute('data-use-stacked');
    const heads = [...table.querySelectorAll(stacked ? '[data-use-cell-title]' : 'th[data-use-column]')]
      .filter((one) => one.checkVisibility())
      .map(({ textContent }) => (stacked ? textContent.replace(/^.* · /su, '') : textContent));
    const lines = [...table.querySelectorAll('[data-use-line]')].filter((one) => one.checkVisibility());

    return [
      {
        id: site.dataset.frameId,
        heads: stacked ? [...new Set(heads)] : heads,
        lines: lines.map((line) =>
          Object.fromEntries(
            [...line.querySelectorAll('td')]
              .filter((cell) => cell.checkVisibility())
              .map((cell) => {
                const shown = getComputedStyle(cell.querySelector(frame) ?? cell);

                return [cell.dataset.useColumn, JSON.stringify(names.map((name) => shown[name]))];
              }),
          ),
        ),
        cells: [...table.querySelectorAll('[data-use-line]')].flatMap((line) => {
          const lookIn = (cell) => getComputedStyle(cell.querySelector(frame) ?? cell);
          const rest = line.querySelector('td[data-use-column="rest"]');

          return [...line.querySelectorAll('td[data-use-column^=":"]')].map((cell) => ({
            at: `${site.dataset.frameId} ${line.dataset.useLine} ${cell.dataset.useColumn}`,
            state: cell.dataset.useColumn,
            isShown: cell.checkVisibility(),
            change: JSON.stringify(
              names.flatMap((name) => (lookIn(cell)[name] === lookIn(rest)[name] ? [] : [[name, lookIn(cell)[name]]])),
            ),
          }));
        }),
      },
    ];
  });

for (const [name, { files }] of Object.entries(PRODUCTS))
  test(`${name}: every value of an input stands beside its own hover, focus and active look`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    let tables = [];
    const read = () =>
      canvas()
        .evaluate(tablesIn, { frame: '.et-form-field-control-frame', names: LOOK })
        .catch(() => []);
    await pick('Form field');
    await waitFor(
      async () => {
        tables = await read();

        return tables.length > 1;
      },
      'the finished view',
      30_000,
    );
    await page.waitForTimeout(1500);
    tables = await read();
    await shot(`${name}-values`);
    const cells = tables.flatMap((table) => table.cells);
    const shownChanges = new Set(cells.filter(({ isShown }) => isShown).map(({ state, change }) => state + change));
    const left = cells.filter(({ isShown }) => !isShown);
    assert.deepEqual(new Set(cells.map(({ state }) => state)), new Set([':hover', ':focus-visible', ':hover:active']));
    assert.ok(left.length, 'a state that changes nothing new leaves its table');
    assert.deepEqual(
      left.filter(({ state, change }) => change !== '[]' && !shownChanges.has(state + change)).map(({ at }) => at),
      [],
      'each look of a state that leaves a table stands in another one',
    );
    const box = tables.find(({ id }) => id.includes('form-field-box'));
    assert.ok(box && !box.heads.includes('Hover'), 'a column without a look of its own leaves its table');
    const hovered = tables.flatMap(({ lines }) => lines.filter((line) => ':hover' in line));
    assert.ok(new Set(hovered.map((line) => line[':hover'])).size > 1, 'a value shows its own hover look');
    assert.ok(hovered.some((line) => line[':hover'] !== line.rest));

    await pick('Skeleton');
    await waitFor(
      async () => canvas().evaluate(() => !!document.querySelector('[data-frame-id*="skeleton"] [data-drawing]')),
      'the skeleton',
    );
    await page.waitForTimeout(1500);
    await shot(`${name}-values-without-control`);
    assert.deepEqual(
      (await read()).flatMap(({ heads }) => heads),
      [],
    );
  });

test('lagerleitstand: a Button in its grid looks as it does under a real pointer and key on its page', async (t) => {
  const { page, canvas, pick } = await openProduct(
    t,
    pageOf('<button et-button type="button" variant="tonal">Tor 4</button>'),
  );
  const prototype = page.getByRole('button', { name: 'Prototyp', exact: true });
  const screen = canvas().locator('[data-screen]');
  const button = screen.getByRole('button', { name: 'Tor 4' });
  const settled = async () => {
    await page.waitForTimeout(800);

    return button.evaluate(styleOf, LOOK);
  };
  await prototype.click();
  await waitFor(() => button.isVisible(), 'the page', 20_000);
  const real = {};
  await screen.locator('.davor').hover();
  real.rest = await settled();
  await button.hover();
  real[':hover'] = await settled();
  await page.mouse.down();
  real[':hover:active'] = await settled();
  await page.mouse.up();
  await screen.locator('.davor').hover();
  await screen.locator('.davor').focus();
  await page.keyboard.press('Tab');
  real[':focus-visible'] = await settled();
  await prototype.click();
  await waitFor(async () => !(await screen.isVisible()), 'the canvas');

  await pick('Button');
  const cell = (column) =>
    canvas().locator(
      `et-design-component-site[data-frame-id*="tonal"] [data-design-host]:not([inert]) td[data-use-column="${column}"] > button`,
    );
  await waitFor(() => cell(':hover').first().isVisible(), 'the grid', 30_000);
  await page.waitForTimeout(1500);
  const drawn = {};
  for (const column of Object.keys(real)) drawn[column] = await cell(column).first().evaluate(styleOf, LOOK);
  assert.notDeepEqual(real[':hover'], real.rest);
  assert.notDeepEqual(real[':hover:active'], real[':hover']);
  assert.notDeepEqual(real[':focus-visible'], real.rest);
  assert.deepEqual(drawn, real);
});
