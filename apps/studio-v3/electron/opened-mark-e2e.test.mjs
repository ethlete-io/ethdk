import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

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
        html: '@if (offen()) {<p studio-component-hinweis></p>}<p studio-component-hinweis></p><b studio-component-preis></b>',
        css: ':host { display: block; padding: 48px; }',
        source: 'export class Anfrage { protected offen = signal(false); }',
      }),
      ...component('hinweis', { name: 'Hinweis', tag: 'p', html: 'Bitte die Tiefe messen' }),
      ...component('preis', { name: 'Preis', tag: 'b', html: 'Ab 90 Euro' }),
      [`${PAGE}.drawings.html`]:
        '<page data-drawing="Offen"><section studio-element-anfrage [offen]="true"></section></page>',
    },
    drawing: 'Offen',
    section: ['anfrage', 'Anfrage'],
    target: ['[studio-component-hinweis]', 'Hinweis'],
    rows: ['Hinweis', 'Hinweis *'],
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main data-section="halle" data-name="Halle"><h2>Halle Nord</h2></main>
<footer data-section="schicht" data-name="Schicht"><div etOverlay mode="modal" role="dialog"><button id="tauschen" et-button type="button" etOverlayTrigger>Tauschen</button><ng-template etOverlaySurface><div studio-component-plan></div></ng-template></div></footer>`,
      [`${PAGE}.css`]: 'main, footer { padding: 32px; } main { min-height: 500px; }',
      ...component('plan', { name: 'Plan', tag: 'div', html: '<h3>Kran</h3><p>Rampe</p>' }),
      [`${PAGE}.drawings.html`]: '<page data-drawing="Wechsel" data-press="tauschen"></page>',
    },
    drawing: 'Wechsel',
    section: ['schicht', 'Schicht'],
    target: ['[studio-component-plan]', 'Plan'],
    rows: ['Plan *'],
  },
};

for (const [name, { files, drawing, section, target, rows }] of Object.entries(PRODUCTS))
  test(`${name}: a click on a component only a condition shows marks it`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, files);
    const [sectionId, sectionName] = section;
    const [selector, label] = target;
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const frameOf = (device) => canvas().locator(`[data-frame-box="page-drawing-${drawing.toLowerCase()}:${device}"]`);
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
    const marked = () =>
      outline
        .locator('.et-tree-node-label')
        .evaluateAll(
          (labels, wanted) =>
            labels
              .filter((one) => one.innerText.trim() === wanted || one.closest('[aria-selected="true"]'))
              .map((one) => `${one.innerText.trim()}${one.closest('[aria-selected="true"]') ? ' *' : ''}`),
          label,
        );
    const is = async (read, wanted, what) => {
      let last;
      await waitFor(async () => (last = JSON.stringify(await read())) === JSON.stringify(wanted), what, 20_000).catch(
        () => assert.deepEqual(JSON.parse(last), wanted, what),
      );
    };
    const outlined = async (device) => {
      const place = await frameOf(device).locator(selector).first().boundingBox();
      const boxes = await frameOf(device)
        .locator('.outline-et-tone-brand-fill')
        .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()));
      const shown = await (await canvas().frameElement()).boundingBox();

      return boxes.map(
        ({ x, y, width }) =>
          Math.abs(x + shown.x - place.x) < 2 &&
          Math.abs(y + shown.y - place.y) < 2 &&
          Math.abs(width - place.width) < 2,
      );
    };
    const click = async (place) => {
      const box = await place.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 4, 'the frames', 90_000);
    for (const device of BOTH) {
      const pages = page.locator('nav[aria-label="Explorer"]');
      if (!(await pages.locator(`[title="${drawing}"]`).count()))
        await pages
          .locator('.et-tree-node')
          .filter({ has: page.locator('[title="Startseite"]') })
          .locator('.et-tree-node-chevron')
          .first()
          .click();
      await pages.locator(`[title="${drawing}"]`).first().click();
      await page.waitForTimeout(800);
      const shownSection = frameOf(device).locator(`[data-section="${sectionId}"]`);
      const box = await shownSection.boundingBox();
      await page.mouse.click(box.x + 3, box.y + box.height - 3);
      const inCondition = `Im Kontext: Startseite „${drawing}“`;
      await is(context, `${inCondition} › ${sectionName}`, `the section is marked on ${device}`);
      await click(frameOf(device).locator(selector).first());
      await is(context, `${inCondition} › ${sectionName} › ${label}`, `the context names it on ${device}`);
      await is(marked, rows, `only its row is marked on ${device}`);
      await is(() => outlined(device), [true], `the canvas marks it on ${device}`);
      await shot(`opened-mark-${name}-${device}`);
      await page.keyboard.press('Escape');
      await is(context, inCondition, `Escape leaves it on ${device}`);
      await page.keyboard.press('Escape');
      await waitFor(async () => !(await context()).includes(drawing), 'Escape leaves the condition', 20_000);
    }
  });
