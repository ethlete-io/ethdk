import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, markSectionIn } from './fixtures/explorer-rows.mjs';
import { copyOf, openProduct, writeRound } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.COMPONENT_JUMP_SHOTS;

const part = (dir, id, { css = '', html, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; } ${css}`,
});
const section = (id, meta) => part('elements', id, { tag: 'section', page: 'start', ...meta });
const placed = (id, name) => `<section studio-element-${id} data-section="${id}" data-name="${name}"></section>`;

const PRODUCTS = [
  {
    name: 'dispatch',
    host: { id: 'touren', name: 'Touren' },
    outer: { id: 'tour', name: 'Tour', text: 'Tour Nord' },
    inner: { id: 'fahrer', name: 'Fahrer', text: 'Frau Yilmaz' },
    bare: 'Lage heute',
    files: {
      'pages/start/page.html': placed('lage', 'Lage') + placed('touren', 'Touren'),
      ...section('lage', { name: 'Lage', html: '<h1>Lage heute</h1>', css: ':host { height: 400px; }' }),
      ...section('touren', { name: 'Touren', html: '<h2>Touren</h2><div studio-component-tour></div>' }),
      ...part('components', 'tour', {
        name: 'Tour',
        tag: 'div',
        html: '<h3>Tour Nord</h3><p studio-component-fahrer></p>',
      }),
      ...part('components', 'fahrer', { name: 'Fahrer', tag: 'p', html: '<span>Frau Yilmaz</span>' }),
    },
  },
  {
    name: 'orchard',
    host: { id: 'sorten', name: 'Sorten' },
    outer: { id: 'apfel', name: 'Apfel', text: 'Boskoop' },
    inner: { id: 'reife', name: 'Reife', text: 'Ab Oktober' },
    bare: 'So kommst du her',
    files: {
      'pages/start/page.html': placed('sorten', 'Sorten') + placed('weg', 'Weg'),
      ...section('sorten', { name: 'Sorten', html: '<ul><li studio-component-apfel></li></ul>' }),
      ...section('weg', { name: 'Weg', html: '<h2>So kommst du her</h2>', css: ':host { height: 1800px; }' }),
      ...part('components', 'apfel', {
        name: 'Apfel',
        tag: 'li',
        html: '<h3>Boskoop</h3><div studio-component-reife></div>',
      }),
      ...part('components', 'reife', { name: 'Reife', tag: 'div', html: '<em>Ab Oktober</em>' }),
    },
  },
];

const cameraIn = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));

    return { scale: view.scale(), tx: view.tx(), ty: view.ty(), scrolls: view.scrolls() };
  });
// Asked with the key of the shell: right after a change the canvas has not got it yet, and says that it prepares nothing.
const isShown = (page) =>
  page.evaluate(() => {
    const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));

    return window.ng.getComponent(document.querySelector('et-canvas')).shows(shell.viewKey());
  });
const markIn = (page) =>
  page.evaluate(() => {
    const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));

    return {
      place: shell.canvasMark().place,
      marked: shell.markedComponent()?.id ?? null,
      alone: shell.aloneComponent()?.id ?? null,
    };
  });

for (const { name, files, outer, inner, bare } of PRODUCTS) {
  test(
    `the ${name}: „Zur Komponente“ opens a drawn component, a button leads back`,
    { timeout: 400_000 },
    async (t) => {
      let product = '';
      const { page, canvas } = await openProduct(t, files, {
        prepare: (design) => {
          product = join(design, 'produkt-a');
        },
      });
      const drawn = (text) => canvas().locator('[data-frame-box]').getByText(text, { exact: true }).first();
      const item = page.getByRole('menuitem', { name: 'Zur Komponente' });
      const back = page.locator('[data-jump-back]');
      const shows = (id) =>
        waitFor(
          async () => (await markIn(page)).alone === id && (await isShown(page)),
          `the view of ${id ?? 'the page'} stands`,
          60_000,
        );
      const rests = async () => {
        let last = '';
        await waitFor(async () => {
          const now = JSON.stringify(await cameraIn(page));
          const isSame = now === last;
          last = now;
          await page.waitForTimeout(400);

          return isSame;
        }, 30_000);
      };
      const pressOn = async (text, options) => {
        await drawn(text).waitFor({ timeout: 60_000 });
        await rests();
        const box = await drawn(text).boundingBox();
        await page.mouse.click(box.x + 4, box.y + box.height / 2, options);
      };
      const jumpTo = async ({ id, text }) => {
        await pressOn(text, { button: 'right' });
        await item.click();
        await shows(id);
      };
      const leadsTo = (label) => back.filter({ hasText: `„${label}“` }).waitFor({ timeout: 10_000 });
      const shot = async (what) => {
        if (!SHOTS) return;
        await mkdir(SHOTS, { recursive: true });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(SHOTS, `${name}-${what}.png`) });
      };
      await page.setViewportSize({ width: 1280, height: 800 });

      await pressOn(bare, { button: 'right' });
      await page.waitForTimeout(500);
      assert.equal(await item.count(), 0, 'no menu where no component stands');

      await pressOn(outer.text, { button: 'right' });
      await item.waitFor();
      await pressOn(bare);
      await item.waitFor({ state: 'detached', timeout: 10_000 });

      await pressOn(outer.text);
      await pressOn(outer.text);
      await waitFor(async () => (await markIn(page)).marked === outer.id, 20_000);
      await page.mouse.move(700, 400);
      await page.mouse.wheel(-30, -90);
      await rests();
      const left = { camera: await cameraIn(page), mark: await markIn(page) };

      await pressOn(outer.text, { button: 'right' });
      await item.waitFor();
      assert.equal(await page.getByRole('menuitem').count(), 1);
      await shot('menu');
      await item.click();
      await shows(outer.id);
      await rests();
      await shot('back');

      const outerView = await cameraIn(page);
      await jumpTo(inner);
      await leadsTo(outer.name);
      await rests();
      await back.click();
      await shows(outer.id);
      await rests();
      assert.deepEqual(await cameraIn(page), outerView, 'the first jump stands as it was left');

      await back.click();
      await shows(null);
      await drawn(bare).waitFor();
      await rests();
      assert.deepEqual(
        { camera: await cameraIn(page), mark: await markIn(page) },
        left,
        'the page stands as it was left',
      );
      await back.waitFor({ state: 'detached', timeout: 10_000 });

      const jumpByKeys = async () => {
        await page.keyboard.press('ContextMenu');
        await item.waitFor({ timeout: 10_000 });
        await page.keyboard.press('Enter');
        await shows(outer.id);
        await back.waitFor();
      };
      await page.locator('et-canvas iframe').first().focus();
      assert.ok(await canvas().evaluate(() => document.hasFocus()), 'the focus is inside the canvas');
      await jumpByKeys();
      await back.click();
      await shows(null);
      await drawn(bare).waitFor();
      await rests();
      await jumpByKeys();
      await componentRowsIn(page, inner.name).first().click();
      await shows(inner.id);
      await back.waitFor({ state: 'detached', timeout: 10_000 });

      await page.locator('et-tree[aria-label="Seiten"] [role="treeitem"]').first().click();
      await shows(null);
      await jumpTo(outer);
      await jumpTo(inner);
      await leadsTo(outer.name);
      await writeFile(join(product, `components/${inner.id}/${inner.id}.html`), `<b>${inner.text}</b>`);
      await rm(join(product, `components/${outer.id}`), { recursive: true });
      const [host] = Object.keys(files).filter((path) => files[path].includes(`studio-component-${outer.id}`));
      await writeFile(join(product, host), `<div studio-component-${inner.id}></div>`);
      await waitFor(async () => !(await back.innerText()).includes(outer.name), 30_000);
      await back.click();
      await shows(null);
      await back.waitFor({ state: 'detached', timeout: 10_000 });
    },
  );
}

for (const { name, files, host, outer } of PRODUCTS) {
  test(`the ${name}: an older round opened on the page is open after the way back`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const older = page.locator('[data-row="round-1"]').getByRole('button', { name: /Runde 1/u });
    const olderFrame = canvas().locator(`[data-frame-box="section:${host.id}:r1:a:desktop"]`);
    const isOpen = async () => (await older.getAttribute('aria-expanded')) === 'true';
    const rested = async () => {
      let last = '';
      await waitFor(async () => {
        const now = JSON.stringify(await cameraIn(page));
        const isSame = now === last;
        last = now;
        await page.waitForTimeout(400);

        return isSame;
      }, 'the view rests');

      return cameraIn(page);
    };
    await page.setViewportSize({ width: 1280, height: 800 });
    await canvas().locator('[data-frame-box="page:desktop"]').getByText(outer.text, { exact: true }).waitFor();
    await markSectionIn(page, host.name);
    for (const round of [1, 2]) await writeRound(product, `${host.id}-round-${round}`, { a: copyOf(files, host.id) });
    await older.waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await rested();
    assert.equal(await isOpen(), false, 'the older round is closed at first');
    await older.click();
    await olderFrame.waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    const left = await rested();
    await shot(`${name}-round-1-left`);

    const drawn = canvas().locator('[data-frame-box="page:desktop"]').getByText(outer.text, { exact: true });
    const box = await drawn.boundingBox();
    await page.mouse.click(box.x + 4, box.y + box.height / 2, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Zur Komponente' }).click();
    await waitFor(
      async () => (await markIn(page)).alone === outer.id && (await isShown(page)),
      'the component stands alone',
    );
    await rested();
    await page.locator('[data-jump-back]').click();
    await waitFor(async () => (await markIn(page)).alone === null && (await isShown(page)), 'the page is back');
    await older.waitFor({ timeout: 30_000 });
    const back = await rested();
    await shot(`${name}-round-2-back`);

    assert.equal(await isOpen(), true, 'the older round is still open');
    await olderFrame.waitFor({ timeout: 30_000 });
    assert.deepEqual(back, left, 'the page stands as it was left');
  });
}

/** From the view after `shownKey` on, the canvas says nothing of an outline that it did not send before that view stood. */
const dropLateOutlines = (canvas, shownKey) =>
  canvas.evaluate((key) => {
    const { postMessage } = MessagePort.prototype;
    let stands = false;
    MessagePort.prototype.postMessage = function (message, ...rest) {
      stands ||= message?.kind === 'measure' && message.measure.key !== key;
      if (!stands || message?.kind !== 'outline') postMessage.call(this, message, ...rest);
    };
  }, shownKey);

for (const { name, files, outer, inner } of PRODUCTS) {
  test(
    `the ${name}: a right click made as soon as the component stands opens the menu`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, files);
      const drawn = (text) => canvas().locator('[data-frame-box]').getByText(text, { exact: true }).first();
      const item = page.getByRole('menuitem', { name: 'Zur Komponente' });
      const askOn = async (text) => {
        const box = await drawn(text).boundingBox();
        await page.mouse.click(box.x + 4, box.y + box.height / 2, { button: 'right' });
        await item.waitFor({ timeout: 10_000 });
      };
      const stands = (id) =>
        waitFor(async () => (await markIn(page)).alone === id && (await isShown(page)), `${id} stands`, 60_000);
      await drawn(outer.text).waitFor({ timeout: 60_000 });
      await stands(null);

      await askOn(outer.text);
      const shownKey = await page.evaluate(() =>
        window.ng.getComponent(document.querySelector('et-studio-shell')).viewKey(),
      );
      await dropLateOutlines(canvas(), shownKey);
      await item.click();
      await stands(outer.id);
      await askOn(inner.text);
      await item.click();
      await stands(inner.id);
    },
  );
}
