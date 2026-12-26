import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, openProduct, squeezed } from './fixtures/split-canvas.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const PAGE = 'pages/start/page';
const WISH = 'Das hier ruhiger.';
const component = (id, { name, tag, html }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: ':host { display: block; padding: 24px; font-size: 22px; }',
});

const PRODUCTS = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1></header>
<p studio-component-hinweis></p>
@if (gesendet()) {<div studio-component-dank></div>}`,
      [`${PAGE}.css`]: 'h1 { padding: 24px; }',
      [`${PAGE}.component.ts`]: 'export class Seite { protected gesendet = signal(false); }',
      ...component('hinweis', { name: 'Hinweis', tag: 'p', html: 'Bitte die Tiefe messen' }),
      ...component('dank', { name: 'Dank', tag: 'div', html: '<h2>Danke</h2>' }),
      [`${PAGE}.drawings.html`]: '<page data-drawing="Gesendet" [gesendet]="true"></page>',
    },
    drawing: 'Gesendet',
    always: ['[studio-component-hinweis]', 'Hinweis'],
    onlyState: ['[studio-component-dank]', 'Dank'],
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main style="display: grid; gap: 16px"><div data-section="halle" data-name="Halle"><h2>Halle Nord</h2></div>
<aside studio-component-uhr></aside></main>
<div etOverlay mode="modal" role="dialog"><button id="tauschen" et-button type="button" etOverlayTrigger>Tauschen</button><ng-template etOverlaySurface><div studio-component-plan></div></ng-template></div>`,
      [`${PAGE}.css`]: 'main { padding: 32px; min-height: 500px; }',
      ...component('uhr', { name: 'Uhr', tag: 'aside', html: '<b>06:40</b>' }),
      ...component('plan', { name: 'Plan', tag: 'div', html: '<h3>Kran</h3><p>Rampe</p>' }),
      [`${PAGE}.drawings.html`]: '<page data-drawing="Wechsel" data-press="tauschen"></page>',
    },
    drawing: 'Wechsel',
    onlyState: ['[studio-component-plan]', 'Plan'],
    always: ['[studio-component-uhr]', 'Uhr'],
  },
};

for (const [name, { files, drawing, always, onlyState }] of Object.entries(PRODUCTS))
  test(`${name}: a click on a component outside every section marks it`, { timeout: 300_000 }, async (t) => {
    const agent = await toldAgent([{ when: WISH, say: 'Gut.', files: {} }]);
    const { page, canvas, shot } = await openProduct(t, files).finally(() => t.after(agent.clear));
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const frameOf = (device) => canvas().locator(`[data-frame-box="page-drawing-${drawing.toLowerCase()}:${device}"]`);
    const context = async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join();
    const marked = async () =>
      (await outline.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts()).map(squeezed);
    const is = async (read, wanted, what) => {
      let last;
      await waitFor(async () => (last = JSON.stringify(await read())) === JSON.stringify(wanted), what, 20_000).catch(
        () => assert.deepEqual(JSON.parse(last), wanted, what),
      );
    };
    const outlined = async (frame, selector) => {
      const place = await frame.locator(selector).first().boundingBox();
      const boxes = await frame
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
    const isMarked = async (frame, [selector, label], { at, shotName }) => {
      await click(frame.locator(selector).first());
      await is(context, `Im Kontext: ${at} › ${label}`, `the context names ${label} in ${at}`);
      await is(marked, [label], `its row is marked in ${at}`);
      await is(() => outlined(frame, selector), [true], `the canvas marks ${label} in ${at}`);
      await shot(`beside-mark-${name}-${shotName}`);
    };
    const tells = async (shown) => {
      const before = (await agent.turns()).length;
      const told = async () => (await agent.turns()).slice(before);
      const field = page.getByLabel('Nachricht an den Agent');
      await field.fill(WISH);
      await field.press('Enter');
      await waitFor(async () => (await told()).includes(WISH), 'the agent is told the wish');
      assert.ok((await told()).includes(`Gezeigt in Studio: ${shown}.`), `${shown} is missing in: ${await told()}`);
      await page.getByRole('button', { name: 'Senden', exact: true }).waitFor({ timeout: 30_000 });
      await page.evaluate(() => document.activeElement?.blur());
    };
    const idOf = ([selector]) => selector.match(/component-([a-z]+)/u)[1];
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 4, 'the frames', 90_000);
    await page.waitForTimeout(1_500);
    const plain = canvas().locator('[data-frame-box]:not([data-frame-box^="page-drawing-"])').first();
    await isMarked(plain, always, { at: 'Startseite', shotName: 'page' });
    await tells(`Startseite › ${always[1]} (Komponente ${idOf(always)})`);
    await page.keyboard.press('Escape');
    await is(marked, [], 'Escape takes the mark of the page');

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
      const at = `Startseite „${drawing}“`;
      await isMarked(frameOf(device), onlyState, { at, shotName: device });
      await tells(`${at} › ${onlyState[1]} (Komponente ${idOf(onlyState)})`);
      await page.keyboard.press('Escape');
      await is(context, `Im Kontext: ${at}`, `Escape leaves the component on ${device}`);
      await page.keyboard.press('Escape');
      await waitFor(async () => !(await context()).includes(drawing), 'Escape leaves the condition', 20_000);
    }
  });
