import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, CLUB, openProduct, SHOP, squeezed } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const STATES = ['hinweis', 'frage'];
const OPEN = 'dialog[open]';
const PARTS = STATES.map(
  (id) =>
    `<button type="button" id="${id}" (click)="${id}Fenster.showModal()">${id}</button><dialog #${id}Fenster>Offen: ${id}</dialog>`,
).join('');

const withStates = (files) => ({
  ...files,
  [`${PAGE}.html`]: `${files[`${PAGE}.html`]}<div style="padding: 90px 24px">${PARTS}</div>`,
  [`${PAGE}.drawings.html`]: STATES.map((id) => `<page data-drawing="${id}" data-press="${id}"></page>`).join('\n'),
});

for (const [name, files] of Object.entries({ shop: SHOP, club: CLUB }))
  test(`${name}: a click on the name above a state picks that state`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, withStates(files));
    const { page, canvas, shot, errors } = app;
    const { placed } = inspecting(app);
    const frames = (device) => canvas().locator(`[data-frame-box^="page-drawing-"][data-frame-box$=":${device}"]`);
    await waitFor(
      async () => (await frames('desktop').locator(OPEN).count()) + (await frames('phone').locator(OPEN).count()) === 4,
      'all states',
      90_000,
    );
    await page.waitForTimeout(2500);
    const selected = page.locator('et-tree[aria-label="Seiten"] [aria-selected="true"] .et-tree-node-label');
    const marked = async () => (await selected.allInnerTexts()).map(squeezed).join();
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return [view.scale(), view.tx(), view.ty()].map(Math.round);
      });
    const isPicked = async (frameId, { row, opened, device, byKey }) => {
      const what = `${device}: ${row}${byKey ? ' by key' : ''}`;
      await placed(frameId, { scale: 0.5, y: 200 });
      const chip = page.locator(`[data-chip="${frameId}"] [role="button"]`);
      await chip.waitFor({ timeout: 10_000 });
      const stood = await viewOf();
      if (byKey) await chip.press('Enter');
      else await chip.click();
      await waitFor(async () => (await marked()) === row, `${what}: its row`, 10_000).catch(async () =>
        assert.fail(`${what}: the marked row is "${await marked()}"`),
      );
      await page.waitForTimeout(700);
      if (!byKey) assert.deepEqual(await viewOf(), stood, `${what}: the view stays`);
      await shot(`state-name-${name}-${device}-${opened ?? 'page'}`);
      const screen = await openPrototype({ page, canvas: canvas() }, device);
      const texts = async () => (await screen.locator(OPEN).allInnerTexts()).map(squeezed).join();
      const wanted = opened ? `Offen: ${opened}` : '';
      await waitFor(async () => (await texts()) === wanted, `${what}: the prototype starts in it`, 10_000).catch(
        async () => assert.fail(`${what}: the prototype has "${await texts()}" open`),
      );
      if (opened) {
        await page.keyboard.press('Escape');
        await waitFor(async () => !(await texts()), `${what}: Escape closes what is open first`, 10_000);
      }
      await leavePrototype({ page, canvas: canvas() });
    };
    const pageRow = await marked();
    assert.ok(pageRow, 'the page is marked first');

    for (const device of BOTH) {
      for (const [index, id] of STATES.entries())
        await isPicked(await frames(device).nth(index).getAttribute('data-frame-box'), { row: id, opened: id, device });
      await isPicked(`page:${device}`, { row: pageRow, device });
    }
    const last = await frames('desktop').last().getAttribute('data-frame-box');
    await isPicked(last, { row: STATES[1], opened: STATES[1], device: 'desktop', byKey: true });
    await isPicked('page:desktop', { row: pageRow, device: 'desktop', byKey: true });
    assert.deepEqual(errors, []);
  });
