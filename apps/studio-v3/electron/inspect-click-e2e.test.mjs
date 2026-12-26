import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { BOTH, copyOf, element, openProduct, roundShown, squeezed, writeRound } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const component = (id, { name, tag, html }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: ':host { display: block; padding: 24px; font-size: 22px; }',
});

const PRODUCTS = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1></header>
<section studio-element-anfrage data-section="anfrage" data-name="Anfrage"></section>`,
      [`${PAGE}.css`]: 'h1 { padding: 24px; }',
      ...element('anfrage', {
        name: 'Anfrage',
        tag: 'section',
        html: '<h2>Ihr Wunsch</h2>@if (offen()) {<div studio-component-hinweis></div>}<b studio-component-preis></b>',
        css: ':host { display: block; padding: 48px; }',
        source: 'export class Anfrage { protected offen = signal(false); }',
      }),
      ...component('hinweis', { name: 'Hinweis', tag: 'div', html: '<h3>Vor dem Termin</h3><p>Tiefe messen</p>' }),
      ...component('preis', { name: 'Preis', tag: 'b', html: '<i>Ab 90 Euro</i><u>Mit Einbau</u>' }),
      [`${PAGE}.drawings.html`]:
        '<page data-drawing="Offen"><section studio-element-anfrage [offen]="true"></section></page>',
    },
    other: '[data-section="kopf"]',
    section: { id: 'anfrage', name: 'Anfrage' },
    beside: { selector: '[studio-element-anfrage] h2', name: 'Ihr Wunsch' },
    inside: { selector: '[studio-component-preis] u', name: 'Mit Einbau', component: 'Preis' },
    siblings: ['Ab 90 Euro', 'Mit Einbau'],
    drawing: { name: 'Offen', selector: '[studio-component-hinweis] p', row: 'Tiefe messen' },
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main studio-element-halle data-section="halle" data-name="Halle"></main>
<footer data-section="schicht" data-name="Schicht"><p>Frühschicht</p></footer>`,
      [`${PAGE}.css`]: 'main, footer { padding: 32px; } main { min-height: 500px; }',
      ...element('halle', {
        name: 'Halle',
        tag: 'main',
        html: `<h2>Halle Nord</h2>@for (nummer of [4, 5]; track nummer) {<article studio-component-tor>Rampe {{ nummer }}</article>}
@if (voll()) {<aside><p>Kein Platz</p><p>Wieder ab Montag</p></aside>}`,
        css: ':host { display: block; }',
        source: 'export class Halle { protected voll = signal(false); }',
      }),
      ...component('tor', {
        name: 'Tor',
        tag: 'article',
        html: '<h3><ng-content /></h3><p>Frei ab Mittag</p><p>Mit Kran</p>',
      }),
      [`${PAGE}.drawings.html`]: '<page data-drawing="Voll"><main studio-element-halle [voll]="true"></main></page>',
    },
    other: '[data-section="schicht"] p',
    section: { id: 'halle', name: 'Halle' },
    beside: { selector: '[studio-element-halle] h2', name: 'Halle Nord' },
    inside: { selector: '[studio-component-tor] p', name: 'Mit Kran', component: 'Tor', use: 'Rampe 5' },
    siblings: ['Frei ab Mittag', 'Mit Kran'],
    drawing: { name: 'Voll', selector: '[studio-element-halle] aside p', row: 'Wieder ab Montag' },
  },
};

const clicking = (app) => {
  const { page } = app;
  const outline = page.locator('et-tree[aria-label="Aufbau"]');
  const rows = () => outline.locator('.et-tree-node [title]').evaluateAll((all) => all.map((one) => one.title));
  const selected = () =>
    outline.locator('.et-tree-node[aria-selected="true"] [title]').evaluateAll((all) => all.map((one) => one.title));
  const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
  const is = async (read, wanted, what) => {
    let last;
    await waitFor(async () => (last = JSON.stringify(await read())) === JSON.stringify(wanted), what, 15_000).catch(
      async () => assert.deepEqual({ is: JSON.parse(last), rows: await rows() }, { is: wanted }, what),
    );
  };
  const { pointIn, move } = inspecting(app);
  const click = async (locator, { key, ...spot } = {}) => {
    await move(await pointIn(locator, spot));
    if (key) await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.up();
    if (key) await page.keyboard.up(key);
  };
  const inspect = (locator) => click(locator, { key: 'Control' });
  const shows = (names, what) => is(async () => (await rows()).filter((row) => names.includes(row)), names, what);
  const hides = (names, what) => is(async () => (await rows()).filter((row) => names.includes(row)), [], what);

  return { rows, selected, context, is, click, inspect, shows, hides };
};

for (const [name, { files, other, section, beside, inside, siblings, drawing }] of Object.entries(PRODUCTS)) {
  test(`${name}: Ctrl and a click mark the innermost element in „Aufbau“`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, canvas, pick, shot } = app;
    const { placed, inFrame } = inspecting(app);
    const { selected, context, is, click, inspect, shows, hides } = clicking(app);
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 4, 'the frames', 90_000);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);

    for (const device of BOTH) {
      const frameId = `page:${device}`;
      const at = (selector) => inFrame(frameId, selector);
      await placed(frameId, { scale: 0.8 });
      await page.waitForTimeout(400);

      await click(at(inside.selector));
      await is(selected, [section.name], `a plain click marks the section on ${device}`);
      await click(at(inside.selector));
      await is(selected, [inside.use ?? inside.component], `a further plain click marks the component on ${device}`);
      await hides(siblings, `a plain click keeps the component folded on ${device}`);
      await page.keyboard.press('Escape');
      await is(selected, [section.name], `Escape goes back to the section on ${device}`);
      await page.keyboard.press('Escape');
      await is(selected, [], `Escape leaves the section on ${device}`);

      await inspect(at(beside.selector));
      await is(selected, [beside.name], `the element of the section is marked on ${device}`);
      await hides(siblings, `no component unfolds on ${device}`);
      await inspect(at(inside.selector));
      await is(selected, [inside.name], `the element inside the component is marked on ${device}`);
      await shows(siblings, `its component unfolds on ${device}`);
      await shot(`inspect-click-${name}-${device}`);
      await page.keyboard.press('Escape');
      await is(selected, [section.name], `Escape goes from the element to the section on ${device}`);
      await hides(siblings, `Escape folds the component on ${device}`);

      await inspect(at(inside.selector));
      await shows(siblings, `the component unfolds again on ${device}`);
      await click(at(other));
      await hides(siblings, `a click in another section folds it on ${device}`);
      await page.keyboard.press('Escape');
      await is(selected, [], `Escape leaves the other section on ${device}`);
    }

    const pages = page.locator('nav[aria-label="Explorer"]');
    if (!(await pages.locator(`[title="${drawing.name}"]`).count()))
      await pages
        .locator('.et-tree-node')
        .filter({ has: page.locator('[title="Startseite"]') })
        .locator('.et-tree-node-chevron')
        .first()
        .click();
    await pick(drawing.name);
    await page.waitForTimeout(800);
    const drawn = inFrame(`page-drawing-${drawing.name.toLowerCase()}:desktop`, drawing.selector);
    await inspect(drawn);
    await is(selected, [drawing.row], 'the element in the further drawing is marked');
    assert.match(await context(), new RegExp(`Startseite „${drawing.name}“`, 'u'));
    await shot(`inspect-click-${name}-drawing`);

    await page
      .locator('et-tree[aria-label="Komponenten"] .et-tree-node-label')
      .filter({ has: page.locator(`[title="${inside.component}"]`) })
      .first()
      .click();
    await is(async () => (await selected()).length, 0, 'the opened component starts without a mark');
    await shows(siblings, 'the opened component lists its elements');
    const alone = canvas().locator(`[data-frame-box$=":desktop"] ${inside.selector}`).filter({ visible: true }).last();
    await alone.waitFor();
    await page.waitForTimeout(800);
    await inspect(alone);
    await is(selected, [inside.name], 'the element of the opened component is marked');
    await shot(`inspect-click-${name}-opened`);
    assert.deepEqual(app.errors, []);
  });

  test(`${name}: Ctrl and a click on a draft choose it like a plain click`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, product, pick } = app;
    const { placed, inFrame } = inspecting(app);
    const { selected, context, is, click, inspect } = clicking(app);
    const copy = copyOf(files, section.id);
    await writeRound(product, `${section.id}-round-1`, {
      a: { ...copy, recommended: true },
      b: { files: { ...copy.files, html: `<h4>Andere Fassung</h4>${copy.files.html}` } },
    });
    await pick(section.name);
    await roundShown(app, { id: section.id, alternatives: ['a', 'b'], devices: ['desktop'] });
    const stateAfter = async (press) => {
      await page.waitForTimeout(1_000);
      const before = await context();
      const frameId = `section:${section.id}:r1:b:desktop`;
      await placed(frameId, { scale: 0.5 });
      await page.waitForTimeout(1_000);
      await press(inFrame(frameId, 'h4'));
      await waitFor(async () => (await context()) !== before, 'the click chooses the draft', 15_000);
      await page.waitForTimeout(500);

      return { context: await context(), selected: await selected() };
    };
    const plain = await stateAfter(click);
    await page.keyboard.press('Escape');
    await is(async () => (await context()) !== plain.context, true, 'Escape leaves the draft');
    await pick(section.name);
    assert.deepEqual(await stateAfter(inspect), plain);
  });
}

test('on a Mac Cmd outlines and marks, Ctrl does not', { timeout: 300_000 }, async (t) => {
  const { files, beside } = PRODUCTS.tischlerei;
  const app = await openProduct(t, files, {
    beforeProduct: async (page) => {
      await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
      await page.reload();
    },
  });
  const { page, canvas } = app;
  const { placed, inFrame, move, pointIn, shows, isGone, staysAway } = inspecting(app);
  const { selected, is, click } = clicking(app);
  await canvas().locator('[data-frame-id="page:desktop"][data-ready]').waitFor({ timeout: 60_000 });
  assert.equal(await canvas().evaluate(() => navigator.platform), 'MacIntel');
  await page.getByRole('button', { name: 'Einpassen' }).click();
  await page.waitForTimeout(1_500);
  await placed('page:desktop', { scale: 0.8 });
  const target = inFrame('page:desktop', beside.selector);
  await move(await pointIn(target));
  await page.keyboard.down('Control');
  await staysAway('with Ctrl');
  await page.keyboard.up('Control');
  await page.keyboard.down('Meta');
  await shows(target, beside.name);
  await page.keyboard.up('Meta');
  await isGone('after the release');
  await click(target, { key: 'Meta' });
  await is(selected, [beside.name], 'Cmd and a click mark the element');
});
