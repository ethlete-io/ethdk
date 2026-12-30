import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, glob, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { currentStateOf } from './states.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

const real = process.env['STUDIO_GRID_PRODUCT'];
const BODY = (html) => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe">${html}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});
const PRODUCTS = {
  tischlerei: BODY(
    '<button et-button type="button" size="sm">Anfragen</button><button et-button type="button" size="lg" variant="outline">Verwerfen</button>',
  ),
  lagerleitstand: BODY('<button et-button type="button" variant="tonal">Tor freigeben</button>'),
};

const takeReal = async (design) => {
  const product = join(design, 'produkt-a');
  await rm(product, { recursive: true });
  await cp(real, product, { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
};

const drawnIn = () => {
  const boxOf = (element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();

    return { left, top, right, bottom };
  };
  const textBoxOf = (element) => {
    const range = document.createRange();
    range.selectNodeContents(element);

    return boxOf(range);
  };

  return [...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')].map((site) => {
    const drawing = site.querySelector('[data-design-host] [data-drawing]');
    const cells = [...(drawing?.querySelectorAll('td > :not([data-use-cell-title])') ?? [])];

    return {
      columns: [...(drawing?.querySelectorAll('th[scope="col"]') ?? [])].map((one) => one.textContent),
      cells: cells.map(boxOf),
      titles: [...(drawing?.querySelectorAll('th') ?? [])].map(textBoxOf),
      hovered: cells.filter((one) => one.matches(':hover')).length,
      loaders: [...site.querySelectorAll('.et-spinner')].map((spinner) =>
        spinner.getAnimations({ subtree: true }).map(({ currentTime }) => currentTime),
      ),
      error: site.querySelector('[data-design-error]')?.textContent ?? null,
    };
  });
};

const touches = (one, other) =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

for (const [name, files] of Object.entries(PRODUCTS))
  test(`${name}: a button opens with all its variants and states beside each other, without a page`, async (t) => {
    const { page, canvas, pick, shot, product } = await openProduct(t, files, real ? { prepare: takeReal } : {});
    await pick('Button');
    let drawn = [];
    await waitFor(async () => {
      drawn = await canvas()
        .evaluate(drawnIn)
        .catch(() => []);

      return drawn.length > 4 && drawn.every(({ cells }) => cells.length) && drawn[0].hovered;
    }, 'the drawings');
    await page.waitForTimeout(1500);
    drawn = await canvas().evaluate(drawnIn);
    const [first] = drawn;
    await shot(name);
    assert.deepEqual(first.columns.slice(0, 5), ['Default', 'Hover', 'Focus', 'Active', 'Disabled']);
    assert.ok(drawn.every(({ error }) => !error));
    const { width } = await canvas().evaluate(() => ({ width: innerWidth }));
    const zoom = await page.getByText(/^\s*\d+\s*%\s*$/u).innerText();
    assert.ok(parseInt(zoom, 10) >= 50, `the first table can be read: it opens at ${zoom}`);
    assert.ok(
      first.cells.every(({ left, right }) => left >= 0 && right <= width),
      'the whole width of the first table is in view',
    );
    const overlaps = drawn.flatMap(({ cells, titles }, at) =>
      [...cells, ...titles].flatMap((box, index, boxes) =>
        boxes.slice(index + 1).flatMap((other) => (touches(box, other) ? [{ at, box, other }] : [])),
      ),
    );
    assert.deepEqual(overlaps, [], 'nothing in a table overlaps');
    const loaders = drawn.flatMap(({ loaders }) => loaders);
    assert.ok(loaders.length && loaders.every((times) => times.length && times.every((time) => time > 0)));
    assert.ok((await readdir(join(product, 'sdk-drawings'))).length);
    if (real) {
      const icon = canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"]:has([et-icon-button])')
        .first();
      const zoomUntil = async (isReached, step) => {
        for (let turn = 0; turn < 60 && !isReached(await icon.boundingBox()); turn++) {
          await page.mouse.wheel(0, step);
          await page.waitForTimeout(100);
        }
      };
      await page.mouse.move(770, 200);
      await zoomUntil((box) => !!box && box.y + box.height < 900, 120);
      const { x, y, width: iconWidth, height } = await icon.boundingBox();
      await page.mouse.move(x + iconWidth / 2, y + height / 2);
      await zoomUntil((box) => !!box && box.width > 480, -60);
      await page.waitForTimeout(1500);
      await shot(`${name}-icon`);
    }
  });

for (const [name, files] of Object.entries(PRODUCTS))
  test(`${name}: a button opened again comes back as it was left, with the states of the browser in its table`, async (t) => {
    const { canvas, pick, page, output } = await openProduct(t, files);
    const cellsOf = () =>
      canvas().evaluate(() =>
        [
          ...document.querySelectorAll(
            '[data-frame-box^="drawing-"] [data-design-host] td > :not([data-use-cell-title])',
          ),
        ]
          .filter((one) => !one.closest('[style*="opacity: 0"]'))
          .map((one) => ({
            isLeft: !!one.isLeft,
            states: [':hover', ':focus-visible', ':active'].filter((state) => one.matches(state)).join(' '),
          })),
      );
    const statesOf = (cells) => cells.map(({ states }) => states);
    const leave = async () => {
      await pick('Startseite');
      await waitFor(
        () => canvas().evaluate(() => !!document.querySelector('[data-frame-box="page:desktop"]')),
        'the page',
      );
      await page.waitForTimeout(1000);
    };
    let before = [];
    await pick('Button');
    await waitFor(
      () => /sdk-alike \{"part":"button"/u.test(output()),
      'the rows that look alike, which the next opening leaves out',
    );
    await leave();
    await pick('Button');
    await waitFor(async () => {
      const last = JSON.stringify(before);
      before = await cellsOf();
      await page.waitForTimeout(1000);

      return statesOf(before).some(Boolean) && JSON.stringify(before) === last;
    }, 'the drawings');
    await canvas().evaluate(() => {
      for (const one of document.querySelectorAll('td > :not([data-use-cell-title])')) one.isLeft = true;
    });
    for (const turn of ['first', 'second']) {
      await leave();
      await pick('Button');
      const back = await waitFor(async () => {
        const cells = await cellsOf();

        return cells.length && cells;
      }, 'the drawings again');
      assert.ok(
        back.every(({ isLeft }) => isLeft),
        `the ${turn} return builds nothing again`,
      );
      assert.deepEqual(statesOf(back), statesOf(before), `the states of the ${turn} return`);
    }
  });

test('the named drawing gives the inputs their values, a trial and a new product color reach its table, the last use takes the drawings along', async (t) => {
  const { dir, page, canvas, pick, shot, product } = await openProduct(t, PRODUCTS.tischlerei);
  const { undo, undoOnce } = stepButtonsOf(page);
  const inputs = page.locator('[data-section-stack="eingaben"]');
  const fieldOf = (name) => inputs.locator(`[data-input-field="${name}"] et-select`);
  const nameOf = (name) => page.locator('[data-chip]').getByRole('button', { name, exact: true });
  const looksOf = (at) =>
    canvas().evaluate((index) => {
      const site = document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"]')[index];

      return [...(site?.querySelectorAll('[data-design-host] td > :not([data-use-cell-title])') ?? [])].map((one) => {
        const { height, backgroundColor } = getComputedStyle(one);

        return { height, backgroundColor };
      });
    }, at);
  await pick('Button');
  await waitFor(async () => (await looksOf(1)).length, 'the second drawing');
  await waitFor(async () => /Filled/u.test(await fieldOf('variant').innerText()), 'the values of the first drawing');
  await nameOf('Tonal').click();
  await waitFor(async () => /Tonal/u.test(await fieldOf('variant').innerText()), 'the values of the named drawing');
  assert.match(await fieldOf('size').innerText(), /Md/u);

  const [first, second] = [await looksOf(0), await looksOf(1)];
  await fieldOf('size').click();
  await page
    .locator('et-select-option')
    .filter({ visible: true, hasText: /^\s*Xl\s*$/u })
    .click();
  await waitFor(
    async () => (await looksOf(1)).every(({ height }, at) => parseFloat(height) > parseFloat(second[at].height)),
    'the trial in the named drawing',
  );
  assert.deepEqual(await looksOf(0), first);
  await shot('marked');
  await nameOf('Filled').click();
  await waitFor(async () => /Filled/u.test(await fieldOf('variant').innerText()), 'the values of the first drawing');
  assert.match(await fieldOf('size').innerText(), /Md/u);
  await waitFor(
    async () => JSON.stringify([await looksOf(0), await looksOf(1)]) === JSON.stringify([first, second]),
    'the trial ends with another name',
  );
  assert.equal(await undo.isEnabled(), false);

  const themes = join(product, 'foundations', 'colors', 'themes.ts');
  const text = await readFile(themes, 'utf8');
  const old = /color: \{ default: '([\d ]+)'/u.exec(text)[1];
  await writeFile(themes, text.replace(old, '10 200 30'));
  await waitFor(
    async () => (await looksOf(0))[0]?.backgroundColor === 'color(srgb 0.0392157 0.784314 0.117647)',
    'the new color in the table',
  );
  await shot('color');
  await waitFor(() => undo.isEnabled(), 'the color is one step');
  const [states] = await Array.fromAsync(glob(join(dir, 'config', '*', 'states', '*', 'produkt-a')));
  const { paths } = await currentStateOf(states);
  assert.ok(paths.includes('foundations/colors/themes.ts'));
  assert.deepEqual(
    paths.filter((path) => path.startsWith('sdk-drawings')),
    [],
  );
  await undoOnce();
  await waitFor(
    async () => JSON.stringify(await looksOf(0)) === JSON.stringify(first),
    'the old color in the table after one step back',
  );
  assert.equal(await undo.isEnabled(), false, 'the drawings are no step of their own');
  assert.ok((await readdir(join(product, 'sdk-drawings'))).length);

  await writeFile(
    join(product, 'pages', 'start', 'page.html'),
    '<section data-section="probe" data-name="Probe">Leer</section>',
  );
  await waitFor(async () => !(await readdir(join(product, 'sdk-drawings'))).length, 'no drawings without a use');
});
