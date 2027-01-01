import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

const pageOf = (html) => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="padding: 24px">${html}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});
const PRODUCTS = {
  tischlerei: {
    hasLabel: false,
    views: ['Form field', 'Select'],
    equal: ['touched=true', 'invalid=true', 'required=true'],
    html: `<et-form-field style="width: 180px"><et-select aria-label="Holz" placeholder="Holz"><et-select-option value="Eiche">Eiche</et-select-option><et-select-option value="Buche">Buche</et-select-option></et-select></et-form-field>`,
  },
  lagerleitstand: {
    hasLabel: true,
    views: ['Form field', 'Input'],
    equal: ['type=text'],
    html: '<et-form-field style="width: 320px"><et-label>Tor</et-label><et-input placeholder="A 12" /></et-form-field>',
  },
};

const statesShownIn = () => [
  ...new Set(
    [...document.querySelectorAll('[data-drawing] :is([data-use-row], td[data-use-column])')]
      .filter((one) => {
        const uses = [...one.querySelectorAll('[data-use]')];
        const standing = uses.length ? uses : [...one.querySelectorAll(':scope > :not([data-use-cell-title])')];

        return standing.some((use) => use.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      })
      .map(({ dataset }) => dataset.useRow ?? dataset.useColumn),
  ),
];

/** The ids of the rows and columns that stand in the view of the component with `title` once it is at rest. */
const shownOf = async ({ pick, canvas, shot }, title, shotName) => {
  await pick(title);
  let shown = [];
  let before;
  await waitFor(
    async () => {
      before = JSON.stringify(shown);
      shown = await canvas().evaluate(statesShownIn);
      await canvas().waitForTimeout(1500);

      return shown.includes('rest') && JSON.stringify(shown) === before;
    },
    `the view of ${title} at rest`,
    60_000,
  );
  await shot(shotName);

  return shown;
};

for (const [name, { html, views, hasLabel, equal }] of Object.entries(PRODUCTS))
  test(`${name}: Studio knows in the background which rows look like the one at rest`, async (t) => {
    const studio = await openProduct(t, pageOf(html));
    const { output } = studio;
    const answers = () => [...output().matchAll(/sdk-alike (\{.*\})/gu)].map(([, json]) => JSON.parse(json));
    await waitFor(() => answers().length >= 2, 'the answers', 90_000);
    if (process.env['STUDIO_SHOT_DIR']) console.log(name, JSON.stringify(answers()));
    const rowsOf = (part) => Object.values(answers().find((answer) => answer.part.endsWith(part)).rows ?? {}).flat();
    const rows = answers().flatMap(({ part }) => rowsOf(part));
    assert.ok(
      answers().every((answer) => answer.rows),
      'every component has an answer',
    );
    assert.equal(rowsOf('form-field').includes('labelMode=floating-outside'), !hasLabel);
    for (const row of equal) assert.ok(rows.includes(row), `${row} looks like the row at rest`);
    for (const title of views)
      assert.ok(
        (await shownOf(studio, title, `${name}-${title}`)).includes(':focus-visible'),
        `the focus stands in the view of ${title}`,
      );
  });

const STATES = [':hover', ':focus-visible', ':hover:active'];
const REACTS =
  '.ziel { padding: 8px; background: #eee; } .ziel:hover { background: #fc6; } .ziel:active { background: #c60; }';
const USES_BUTTON = '<button et-button type="button">Mehr</button>';
const SORTE = 'components/sorte/sorte';
const SPIEL = 'components/spiel/spiel';
const PADDED = ':host { display: block; padding: 8px; background: rgb(240, 243, 250); }';
const shopWith = (css) => ({
  ...SHOP,
  [`${SORTE}.html`]: `<b>{{ name() }}</b><span>{{ preis() }} Euro</span>@if (knapp()) {<i>Fast weg</i>}${USES_BUTTON}`,
  [`${SORTE}.css`]: `${PADDED} ${css}`,
  [`${SORTE}.component.ts`]:
    'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); public knapp = input(false); }',
});
const clubWith = (css) => ({
  ...CLUB,
  [`${SPIEL}.html`]: `<b>Gegen {{ gast() }}</b>@if (heim()) {<span>Heimspiel</span>}${USES_BUTTON}`,
  [`${SPIEL}.css`]: `${PADDED} ${css}`,
});

/** `gone` and `kept` are the components whose view shows no state of the browser, and those that show at least the one under the pointer, each with the title of its row. */
const REACTING = {
  'tischlerei: a part with links, and one whose single buttons have no view of their own': {
    gone: { scrollable: 'Scrollable' },
    kept: { 'forms/selection-list/segmented-button-group': 'Segmented button group' },
    files: {
      ...pageOf(
        '<et-scrollable><a class="ziel" href="#a">Eiche</a><a class="ziel" href="#b">Buche</a></et-scrollable><et-segmented-button-group value="a" aria-label="Holz"><et-segmented-button value="a">Eiche</et-segmented-button><et-segmented-button value="b">Buche</et-segmented-button></et-segmented-button-group>',
      ),
      'pages/start/page.css': REACTS,
    },
  },
  'shop: a component that only uses a button': {
    gone: { 'own:sorte': 'Sorte' },
    kept: { button: 'Button' },
    files: shopWith(''),
  },
  'club: a component that only uses a button': {
    gone: { 'own:spiel': 'Spiel' },
    kept: { button: 'Button' },
    files: clubWith(''),
  },
  'shop: a component that changes itself around a button': {
    gone: {},
    kept: { 'own:sorte': 'Sorte' },
    files: shopWith(':host(:hover) { background: #fea; }'),
  },
  'club: a component that under the pointer changes only the button it uses': {
    gone: {},
    kept: { 'own:spiel': 'Spiel' },
    files: clubWith(':host(:hover) button { background: #fea; }'),
  },
};

for (const [name, { gone, kept, files }] of Object.entries(REACTING))
  test(`${name}: the states of the browser stand where something reacts`, async (t) => {
    const studio = await openProduct(t, files);
    const { output } = studio;
    const answered = () => [...output().matchAll(/sdk-alike (\{.*\})/gu)].map(([, json]) => JSON.parse(json).part);
    const all = { ...gone, ...kept };
    await waitFor(() => Object.keys(all).every((part) => answered().includes(part)), 'the answers', 90_000);
    for (const [part, title] of Object.entries(all)) {
      const shown = await shownOf(studio, title, `${name.split(':')[0]}-${title}`);
      const states = shown.filter((id) => STATES.includes(id));
      if (part in gone) assert.deepEqual(states, [], `${part} leaves the states to what it holds`);
      else assert.ok(states.includes(':hover'), `${part} shows its look under the pointer`);
    }
  });

const glassOf = (html) =>
  `<div style="padding: 0.3px 0; backdrop-filter: blur(12px); background: rgb(120 120 120 / 20%)">${html}</div>`;

for (const [name, { html, views }] of Object.entries(PRODUCTS))
  test(`${name}: a part that stands on glass gets an answer too`, async (t) => {
    const studio = await openProduct(t, pageOf(glassOf(html)));
    const { output } = studio;
    const answers = () => [...output().matchAll(/sdk-alike (\{.*\})/gu)].map(([, json]) => JSON.parse(json));
    await waitFor(() => answers().length >= 2, 'the answers', 90_000);
    for (const { part, rows } of answers()) {
      assert.ok(rows, `${part} has a steady picture`);
      assert.ok(Object.values(rows).flat().length, `${part} has rows that look like the one at rest`);
    }
    for (const title of views)
      assert.ok(
        (await shownOf(studio, title, `${name}-glass-${title}`)).includes(':focus-visible'),
        `the focus stands in the view of ${title}`,
      );
  });

const GRIDS = {
  tischlerei: {
    equal: ['stretchContents=true'],
    different: ['iconAlignment=end', 'size=xs', 'disabled=true', 'loading=true', ':focus-visible', ':hover'],
    html: '<button et-button type="button" size="lg"><i ngProjectAs="[etIcon]" style="display: block; width: 14px; height: 14px; background: currentColor"></i>Anfragen</button>',
  },
  lagerleitstand: {
    equal: ['stretchContents=true', 'iconAlignment=end'],
    different: ['size=xl', 'disabled=true', 'loading=true', ':focus-visible', ':hover'],
    html: '<a et-button href="#" variant="outline">Tor 4 freigeben</a>',
  },
};

for (const [name, { html, equal, different }] of Object.entries(GRIDS))
  test(`${name}: Studio knows which rows and columns of a grid look like the one at rest`, async (t) => {
    const { output, pick, shot, page } = await openProduct(t, pageOf(html));
    const answerOf = () =>
      [...output().matchAll(/sdk-alike (\{.*\})/gu)]
        .map(([, json]) => JSON.parse(json))
        .find(({ part }) => part.endsWith('button'));
    await waitFor(answerOf, 'the answer', 90_000);
    const { rows } = answerOf();
    if (process.env['STUDIO_SHOT_DIR']) {
      console.log(name, JSON.stringify(answerOf()));
      await pick('Button');
      await page.waitForTimeout(4000);
      await shot(`${name}-grid`);
    }
    assert.ok(rows, 'the grid has an answer');
    const alike = Object.values(rows).flat();
    for (const id of equal) assert.ok(alike.includes(id), `${id} looks like the rest`);
    for (const id of different) assert.ok(!alike.includes(id), `${id} is seen`);
  });

const NARROW = PRODUCTS.tischlerei.html.replace('180px', '140px');
const LEAVING = {
  tischlerei: {
    ...{ name: 'Form field', part: 'form-field', row: 'labelMode=floating-outside' },
    html: NARROW,
    changed: NARROW.replace('<et-select ', '<et-label>Holz</et-label><et-select '),
  },
  lagerleitstand: {
    ...{ name: 'Button', part: 'button', row: 'iconAlignment=end' },
    html: GRIDS.lagerleitstand.html,
    changed: GRIDS.lagerleitstand.html.replace(
      'Tor 4',
      '<i ngProjectAs="[etIcon]" style="display: block; width: 14px; height: 14px; background: currentColor"></i>Tor 4',
    ),
  },
};

const shownIn = () => {
  const drawings = [
    ...document.querySelectorAll('et-design-component-site[data-frame-id^="drawing-"] [data-drawing]'),
  ].filter((drawing) => drawing.checkVisibility({ opacityProperty: true }));
  const seen = drawings
    .flatMap((drawing) => [...drawing.querySelectorAll('[data-use-row], th[data-use-column], [data-use-line]')])
    .filter((one) => one.checkVisibility());

  const withoutGround = new CSSStyleSheet();
  withoutGround.replaceSync('[data-drawing][data-drawing-ground]::after { display: none !important; }');
  document.adoptedStyleSheets.push(withoutGround);
  const cut = drawings.filter((drawing) => drawing.scrollWidth > drawing.clientWidth).length;
  document.adoptedStyleSheets.pop();

  return {
    ids: seen.map(({ dataset }) => dataset.useRow ?? dataset.useColumn ?? dataset.useLine),
    titles: seen.flatMap((one) => one.querySelector(':scope > [data-use-title]')?.textContent ?? []),
    names: drawings.flatMap((drawing) =>
      [drawing, ...drawing.querySelectorAll('[data-use-also]')].flatMap(({ dataset }) => dataset.useAlso ?? []),
    ),
    widths: Object.fromEntries(
      seen.flatMap((one) =>
        one.matches('tr')
          ? []
          : [
              [
                `${one.closest('[data-frame-id]').dataset.frameId} ${one.dataset.useRow ?? one.dataset.useColumn}`,
                one.offsetWidth,
              ],
            ],
      ),
    ),
    cut,
  };
};

const viewOf = ({ canvas, pick, page, shot }, { product, name }) => {
  const shown = () =>
    canvas()
      .evaluate(shownIn)
      .catch(() => ({ ids: [] }));

  return {
    shown,
    open: async (step) => {
      await pick(name);
      await waitFor(async () => (await shown()).ids.includes('rest'), `the drawings, ${step}`, 60_000);
      let last;
      await waitFor(
        async () => {
          const before = last;
          last = JSON.stringify(await shown());
          await page.waitForTimeout(2500);

          return last === before;
        },
        `the drawings at rest, ${step}`,
        60_000,
      );
      await shot(`${product}-${step}`);

      return JSON.parse(last);
    },
    close: async () => {
      await pick('Startseite');
      await waitFor(async () => !(await shown()).ids.length, 'the page');
    },
  };
};

for (const [product, { name, part, row, html, changed }] of Object.entries(LEAVING))
  test(`${product}: what looks like the component at rest is left out the next time it is opened`, async (t) => {
    const { output, pick, shot, page, canvas, product: folder } = await openProduct(t, pageOf(html));
    const answers = () =>
      [...output().matchAll(/sdk-alike (\{.*\})/gu)]
        .map(([, json]) => JSON.parse(json))
        .filter((answer) => answer.part.endsWith(part));
    const { shown, open, close } = viewOf({ canvas, pick, page, shot }, { product, name });
    assert.equal(answers().length, 0);
    const all = await open('all');
    assert.ok(all.ids.includes(row), 'without an answer every row is there');
    assert.deepEqual(all.names, []);
    await waitFor(() => answers().length, 'the answer', 90_000);
    await page.waitForTimeout(1000);
    assert.deepEqual(await shown(), all, 'an answer moves nothing in the open view');

    await close();
    const less = await open('less');
    assert.ok(!less.ids.includes(row) && less.ids.length < all.ids.length, 'the equal row is left out');
    assert.ok(less.ids.includes(':focus-visible'));
    assert.ok(less.names.length, 'its name stands at the rest');
    const kept = Object.keys(less.widths).filter((id) => id in all.widths);
    assert.ok(kept.some((id) => id.endsWith(' rest')));
    const widthsIn = ({ widths }) => kept.map((id) => `${id}: ${widths[id]}`);
    assert.deepEqual(widthsIn(less), widthsIn(all), 'the names move nothing');
    assert.equal(less.cut, 0, 'the names stay in the drawing');

    const before = answers().length;
    await writeFile(join(folder, 'pages/start/page.html'), pageOf(changed)['pages/start/page.html']);
    await waitFor(() => answers().length > before, 'the answer after the edit', 90_000);
    await page.waitForTimeout(1000);
    assert.ok(!(await shown()).ids.includes(row), 'the open view keeps what it shows');
    await close();
    assert.ok((await open('changed')).ids.includes(row), 'the row that differs now is back');
  });

const NAMED = {
  shop: {
    ...{ name: 'Carousel', part: 'carousel', isWide: true },
    html: '<et-carousel style="width: 900px"><div etCarouselItem><p>Huila</p></div><div etCarouselItem><p>Nyeri</p></div></et-carousel>',
  },
  tischlerei: {
    ...{ name: 'Form field', part: 'form-field', isWide: true },
    html: PRODUCTS.tischlerei.html.replace('180px', '700px'),
  },
  lagerleitstand: {
    ...{ name: 'Form field', part: 'form-field', isWide: false },
    html: NARROW,
  },
};

const namesIn = () =>
  [...document.querySelectorAll('[data-design-host]:not([inert]) [data-use-title][data-use-also]')]
    .filter((one) => one.checkVisibility())
    .map((title) => {
      const drawing = title.closest('[data-drawing]');
      const { paddingLeft, paddingRight } = getComputedStyle(drawing);

      return {
        names: parseFloat(getComputedStyle(title, '::after').width),
        drawing: drawing.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight),
      };
    });

const openedAgain = async (t, { product, name, part, html, step }) => {
  const app = await openProduct(t, pageOf(html));
  const { open, close } = viewOf(app, { product, name });
  await open(`${step}-first`);
  const answers = () => [...app.output().matchAll(/sdk-alike (\{.*\})/gu)].map(([, json]) => JSON.parse(json));
  await waitFor(() => answers().some((answer) => answer.part.endsWith(part) && answer.rows), 'the answer', 90_000);
  await app.page.waitForTimeout(1000);
  await close();
  await open(step);

  return app.canvas();
};

for (const [product, { name, part, isWide, html }] of Object.entries(NAMED))
  test(`${product}: the names of the rows left out use the width of the drawing of ${name}`, async (t) => {
    const canvas = await openedAgain(t, { product, name, part, html, step: 'named' });
    const [seen] = await canvas.evaluate(namesIn);
    assert.ok(seen, 'the row at rest names others');
    assert.ok(Math.abs(seen.names - seen.drawing) <= 1, JSON.stringify(seen));
    assert.equal(seen.drawing > 240, isWide, `the names alone make no drawing wide: ${seen.drawing}`);
  });

const TOGETHER = {
  tischlerei: {
    ...{ name: 'Select', part: 'select' },
    html: '<et-form-field style="width: 180px"><et-select aria-label="Holz" placeholder="Holz"><et-select-option value="Eiche">Eiche</et-select-option></et-select></et-form-field>',
  },
  lagerleitstand: {
    ...{ name: 'Rating', part: 'rating' },
    html: '<et-rating style="width: 320px"><et-label>Zustand der Rampe</et-label></et-rating>',
  },
};

const looksIn = (pair) =>
  ['rest', pair].map((id) => {
    const row = [
      ...document.querySelectorAll(`et-design-component-site[data-frame-id^="drawing-"] [data-use-row="${id}"]`),
    ].find((one) => one.checkVisibility({ opacityProperty: true }));
    const drawn = [...row.querySelectorAll(':scope > :not([data-use-title]), :scope > :not([data-use-title]) *')];

    return JSON.stringify(
      drawn.map((one) => {
        const { color, borderColor, backgroundColor, opacity } = getComputedStyle(one);

        return [one.localName, color, borderColor, backgroundColor, opacity, one.getBoundingClientRect().height];
      }),
    );
  });

for (const [product, { name, part, html }] of Object.entries(TOGETHER))
  test(`${product}: two values without a look of their own that are seen together stand as one row at the next opening`, async (t) => {
    const { output, pick, shot, page, canvas } = await openProduct(t, pageOf(html));
    const { shown, open, close } = viewOf({ canvas, pick, page, shot }, { product, name });
    const logged = (kind) =>
      [...output().matchAll(new RegExp(`${kind} (\\{.*\\})`, 'gu'))]
        .map(([, json]) => JSON.parse(json))
        .find((answer) => answer.part.endsWith(part));
    const pair = 'touched=true invalid=true';
    await waitFor(() => logged('sdk-alike'), 'the rows', 90_000);
    const before = await open('before');
    assert.ok(!before.ids.includes(pair));
    await waitFor(() => logged('sdk-pairs'), 'the pairs', 240_000);
    const alike = Object.values(logged('sdk-alike').rows).flat();
    const pairs = Object.values(logged('sdk-pairs').pairs).flat();
    for (const id of ['touched=true', 'invalid=true']) assert.ok(alike.includes(id), `${id} alone looks like the rest`);
    assert.deepEqual(pairs.find(({ ids }) => ids.join(' ') === pair)?.values, {
      touched: true,
      invalid: true,
    });
    assert.ok(!pairs.some(({ ids }) => ids.join(' ') === 'touched=true required=true'), 'a pair without a look');

    await page.waitForTimeout(1000);
    assert.deepEqual(await shown(), before, 'the pairs change nothing in the open view');
    await close();
    const after = await open('pairs');
    assert.ok(after.ids.includes(pair), 'the pair has its row');
    assert.ok(after.titles.includes('Touched · Invalid'), after.titles.join(', '));
    assert.equal(new Set(after.titles).size, after.titles.length, 'no row twice');
    const [atRest = ''] = after.names;
    assert.ok(!/Invalid|Touched/u.test(atRest), `not named at the rest: ${atRest}`);
    assert.equal(after.cut, 0);
    const looks = () => canvas().evaluate(looksIn, pair);
    const [first, own] = await looks();
    assert.notEqual(first, own);
    await page.locator('[data-input-field="disabled"]').getByRole('switch').click();
    await waitFor(async () => (await looks())[0] !== first, 'the tried value in the first drawing');
    assert.equal((await looks())[1], own, 'the row of the pair keeps its own values');
  });

const TELLING = {
  tischlerei: {
    row: 'Button',
    html: '<p><button et-button type="button">Anfragen</button></p><p><button et-button type="button" variant="outline"><i ngProjectAs="[etIcon]" style="display: block; width: 14px; height: 14px; background: currentColor"></i>Merken</button></p>',
  },
  lagerleitstand: {
    row: 'Button',
    html: '<p><a et-button href="#" size="lg">Tor 4 freigeben</a></p><p><a et-button href="#">Plan<i ngProjectAs="[etIcon]" style="display: block; width: 18px; height: 6px; background: currentColor"></i></a></p>',
  },
};

for (const [product, { row, html }] of Object.entries(TELLING))
  test(`${product}: an input without a look on the first use is shown on the one of the page that has it`, async (t) => {
    const { output, pick, shot, page, canvas } = await openProduct(t, pageOf(html));
    const filled = () =>
      canvas()
        .locator('[data-drawing]')
        .evaluateAll((drawings) => drawings.map((one) => one.querySelectorAll('td i').length));
    await pick(row);
    await waitFor(async () => (await filled()).length, 'the first look');
    await page.waitForTimeout(1000);
    assert.ok((await filled()).every((count) => count === 0));
    await shot(`${product}-uses-before`);
    await waitFor(() => output().includes('sdk-uses '), 'the choice', 240_000);
    await waitFor(async () => (await filled()).some((count) => count > 0), 'the use that shows the input');
    assert.equal((await filled()).filter((count) => count > 0).length, 1, 'no other drawing changes');
    await canvas()
      .locator('[data-drawing]:has(td i)')
      .evaluate((one) => one.scrollIntoView({ block: 'center' }));
    await shot(`${product}-uses-after`);
  });
