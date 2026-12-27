import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';
import { BOTH, copyOf, element, openProduct, roundShown, squeezed, writeRound } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const CALMER = 'Das hier ruhiger.';
const WITHOUT = 'Das hier weg.';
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
    first: { selector: '[studio-component-preis] i', html: '<i>Ab 90 Euro</i>' },
    component: { id: 'preis', selector: '[studio-component-preis]', way: 'Preis' },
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
    first: { selector: '[studio-component-tor] p:nth-of-type(1)', html: '<p>Frei ab Mittag</p>' },
    component: { id: 'tor', selector: '[studio-component-tor]', way: 'Tor › Rampe 5' },
    heading: { selector: '[studio-component-tor] h3', way: 'Tor › Rampe 5' },
    drawing: { name: 'Voll', selector: '[studio-element-halle] aside p', row: 'Wieder ab Montag' },
  },
};

const clicking = (app) => {
  const { page, canvas } = app;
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
  const { pointIn, move, inFrame } = inspecting(app);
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
  const outlined = (selector, what) =>
    Promise.all(
      BOTH.map((device) =>
        is(
          async () => {
            const marks = await canvas()
              .locator(`[data-frame-box="page:${device}"] .outline-et-tone-brand-fill.outline-4`)
              .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
            const wanted = await inFrame(`page:${device}`, selector).evaluate((one) =>
              one.getBoundingClientRect().toJSON(),
            );

            return marks.map((mark) =>
              ['left', 'top', 'right', 'bottom'].every((side) => Math.abs(mark[side] - wanted[side]) < 1.5),
            );
          },
          [true],
          `${what}: outlined on ${device}`,
        ),
      ),
    );

  return { rows, selected, context, is, click, inspect, shows, hides, outlined };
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

for (const [name, product] of Object.entries(PRODUCTS))
  test(`${name}: the marked element is what the chat and the canvas name`, { timeout: 300_000 }, async (t) => {
    const { files, section, beside, inside, siblings, first, component, heading } = product;
    const source = `components/${component.id}/${component.id}.html`;
    const agent = await toldAgent([
      { when: CALMER, say: 'Gut.', files: {} },
      { when: WITHOUT, say: 'Ist weg.', files: { [source]: files[source].replace(first.html, '') } },
    ]);
    const app = await openProduct(t, files).finally(() => t.after(agent.clear));
    const { page, canvas, shot } = app;
    const { placed, inFrame } = inspecting(app);
    const { selected, context, is, click, inspect, shows, outlined } = clicking(app);
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const here = `Startseite › ${section.name}`;
    const contextIs = (way, what) => is(context, `Im Kontext: ${way}`, what);
    const say = async (text) => {
      const field = page.getByLabel('Nachricht an den Agent');
      await field.fill(text);
      await field.press('Enter');
      await waitFor(async () => (await agent.turns()).includes(text), `the agent is told ${text}`);
      await page.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });

      return (await agent.turns()).trim().split('\n').at(-1);
    };
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 4, 'the frames', 90_000);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    await placed('page:desktop', { scale: 0.6, x: 16 });
    await page.waitForTimeout(400);
    const at = (selector) => inFrame('page:desktop', selector);

    await inspect(at(beside.selector));
    await contextIs(`${here} › ${beside.name}`, 'the element of the section');
    await outlined(beside.selector, 'the element of the section');
    await shot(`inspect-context-${name}-page`);

    await inspect(at(inside.selector));
    await contextIs(`${here} › ${component.way} › ${inside.name}`, 'the element inside the component');
    await outlined(inside.selector, 'the element inside the component');
    await shot(`inspect-context-${name}-row`);
    const told = await say(CALMER);
    assert.ok(told.includes(`${here} › ${component.way} › ${inside.name} (Komponente ${component.id}, `), told);

    if (heading) {
      await inspect(at(heading.selector));
      await contextIs(`${here} › ${heading.way}`, 'the same name is said once');
      await outlined(heading.selector, 'the heading');
    }

    await click(at(inside.selector));
    await contextIs(`${here} › ${component.way}`, 'the next plain click');
    await outlined(component.selector, 'the next plain click');

    await inspect(at(inside.selector));
    await shows(siblings, 'the component unfolds');
    await outline
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${siblings[0]}"]`) })
      .click();
    await is(selected, [siblings[0]], 'a click on the row');
    await contextIs(`${here} › ${component.way} › ${siblings[0]}`, 'a click on the row');
    await outlined(first.selector, 'a click on the row');

    await say(WITHOUT);
    await at(first.selector).filter({ hasText: siblings[0] }).waitFor({ state: 'detached', timeout: 30_000 });
    await contextIs(`${here} › ${component.way}`, 'the element is gone');
    await outlined(component.selector, 'the element is gone');
    await shot(`inspect-context-${name}-gone`);
    assert.deepEqual(app.errors, []);
  });

const SAME = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<section studio-element-anfrage data-section="anfrage" data-name="Anfrage"></section>`,
      [`${PAGE}.css`]: 'section { min-height: 400px; }',
      ...element('anfrage', {
        name: 'Anfrage',
        tag: 'section',
        html: '<h2>Anfrage</h2><b studio-component-preis></b><p>Mit Aufmaß</p><p>Mit Aufmaß</p><div studio-component-hinweis></div><div studio-component-hinweis></div>',
        css: ':host { display: block; padding: 48px; }',
      }),
      ...component('preis', { name: 'Preis', tag: 'b', html: '<i>Preis</i><u>Ab 90 Euro</u>' }),
      ...component('hinweis', { name: 'Hinweis', tag: 'div', html: '<em>Tiefe messen</em>' }),
    },
    section: { id: 'anfrage', name: 'Anfrage' },
    marks: [
      { what: 'named as the section', at: '[studio-element-anfrage] h2', way: '' },
      { what: 'named as the component', at: '[studio-component-preis] i', way: ' › Preis', component: 'preis' },
      { what: 'the first of two equal ones', at: '[studio-element-anfrage] p:nth-of-type(1)', way: ' › Mit Aufmaß' },
      { what: 'the second of two equal ones', at: '[studio-element-anfrage] p:nth-of-type(2)', way: ' › Mit Aufmaß' },
    ],
    uses: [
      { at: '[studio-component-preis]', way: ' › Preis', component: 'preis' },
      ...[1, 2].map((nth) => ({
        at: `[studio-component-hinweis]:nth-of-type(${nth})`,
        way: ' › Hinweis › Tiefe messen',
        component: 'hinweis',
        isAlike: true,
      })),
    ],
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: '<main studio-element-halle data-section="halle" data-name="Halle"></main>',
      [`${PAGE}.css`]: 'main { padding: 32px; }',
      ...element('halle', {
        name: 'Halle',
        tag: 'main',
        html: `<header><h2>Halle</h2></header>@for (nummer of [4, 5]; track nummer) {<article studio-component-tor>Rampe {{ nummer }}</article>}
<aside><h4>Früh</h4><ul><li studio-component-schicht></li></ul><h4>Spät</h4><ul><li studio-component-schicht></li></ul></aside>`,
        css: ':host { display: block; }',
      }),
      ...component('tor', {
        name: 'Tor',
        tag: 'article',
        html: '<h3><ng-content /></h3><p>Mit Kran</p><p>Mit Kran</p>',
      }),
      ...component('schicht', { name: 'Schicht', tag: 'li', html: '<span>Voll besetzt</span>' }),
    },
    section: { id: 'halle', name: 'Halle' },
    marks: [
      { what: 'named as the section', at: '[studio-element-halle] h2', way: '' },
      { what: 'named as the component', at: '[studio-component-tor] h3', way: ' › Tor › Rampe 5', component: 'tor' },
      {
        what: 'the first of two equal ones',
        at: '[studio-component-tor] p:nth-of-type(1)',
        way: ' › Tor › Rampe 5 › Mit Kran',
        component: 'tor',
      },
      {
        what: 'the second of two equal ones',
        at: '[studio-component-tor] p:nth-of-type(2)',
        way: ' › Tor › Rampe 5 › Mit Kran',
        component: 'tor',
      },
    ],
    uses: [
      { at: '[studio-component-tor]', way: ' › Tor › Rampe 5', component: 'tor' },
      ...[1, 2].map((nth) => ({
        at: `ul:nth-of-type(${nth}) > [studio-component-schicht]`,
        way: ' › Schicht',
        component: 'schicht',
        isAlike: true,
      })),
    ],
  },
};

for (const [name, { files, section, marks, uses }] of Object.entries(SAME))
  test(`${name}: the agent is told exactly the marked element when names repeat`, { timeout: 300_000 }, async (t) => {
    const agent = await toldAgent([{ when: CALMER, say: 'Gut.', files: {} }]);
    const app = await openProduct(t, files).finally(() => t.after(agent.clear));
    const { page, canvas } = app;
    const { placed, inFrame } = inspecting(app);
    const { context, is, click, inspect, outlined } = clicking(app);
    let turns = 0;
    const told = async () => {
      const field = page.getByLabel('Nachricht an den Agent');
      await field.fill(CALMER);
      await field.press('Enter');
      const lines = async () => (await agent.turns()).trim().split('\n').filter(Boolean);
      await waitFor(async () => (await lines()).length > turns, 'the agent is told');
      await page.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });
      const all = await lines();
      turns = all.length;
      const content = JSON.parse(all.at(-1));

      return typeof content === 'string' ? content : content.map(({ text }) => text ?? '').join('\n');
    };
    const elementIn = (text) => /^Markiertes Element: (.+)$/mu.exec(text)?.[1] ?? null;
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 2, 'the frames', 90_000);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    await placed('page:desktop', { scale: 0.6, x: 16 });
    await page.waitForTimeout(400);

    const toldOf = async ({ what, at, way, component }) => {
      const line = `Startseite › ${section.name}${way}`;
      await is(context, `Im Kontext: ${line}`, what);
      await outlined(at, what);
      const text = await told();
      const ids = [component && `Komponente ${component}`, `Abschnitt ${section.id}`].filter(Boolean).join(', ');
      assert.ok(text.includes(`Gezeigt in Studio: ${line} (${ids}).`), text);

      return elementIn(text);
    };
    const findsOnly = async (selector, { what, at }) => {
      assert.ok(selector, what);
      const found = canvas().locator(`[data-frame-box="page:desktop"]`).locator(selector);
      assert.equal(await found.count(), 1, `${what}: ${selector} finds one element`);
      assert.ok(
        await found.evaluate((one, wanted) => one === wanted, await inFrame('page:desktop', at).elementHandle()),
        `${what}: ${selector} finds the marked one`,
      );
    };

    const whole = { at: `[data-section="${section.id}"]`, way: '', what: 'the whole section' };
    await click(inFrame('page:desktop', marks[0].at));
    assert.equal(await toldOf(whole), null, 'a marked section needs no selector');

    for (const mark of marks) {
      await inspect(inFrame('page:desktop', mark.at));
      await findsOnly(await toldOf(mark), mark);
    }

    for (const { isAlike, ...use } of uses) {
      const mark = { ...use, what: `the whole component at ${use.at}` };
      await click(inFrame('page:desktop', mark.at));
      const selector = await toldOf(mark);
      if (isAlike) await findsOnly(selector, mark);
      else assert.equal(selector, null, `${mark.what}: its name says which one is meant`);
    }
    assert.deepEqual(app.errors, []);
  });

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
