import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, element, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const OPENER = `<div etOverlay mode="modal" role="dialog"><button class="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p class="inhalt">Wirklich senden?</p></ng-template></div>`;
const LOOK = `
:root { --eigen-wurzel: 7px; }
body { --eigen-farbe: rgb(1, 2, 3); font-size: 19px; line-height: 1.7; letter-spacing: 0.4px; word-spacing: 2px; font-weight: 500; font-style: italic; text-indent: 3px; cursor: help; }
.lang { height: 1500px; }`;
const PRODUCTS = { shop: SHOP, club: CLUB };

const pageOf = (files) => ({
  ...files,
  'pages/start/page.html': `${OPENER}${files['pages/start/page.html']}<div class="lang"></div><div class="unten">${OPENER}</div>`,
  'pages/start/page.css': files['pages/start/page.css'] + LOOK,
});

/** Every computed value a bare element inherits in the overlay, in the page of the frame, and in a document of its own with the css of the page. */
const inheritedOf = (content, css) =>
  content.evaluate((element, pageCss) => {
    const valuesIn = (parent) => {
      const probe = parent.ownerDocument.createElement('i');
      probe.style.cssText = 'all: unset; position: absolute; width: 0; height: 0;';
      parent.append(probe);
      const values = Object.fromEntries(
        [...probe.computedStyleMap()].map(([name, value]) => [name, value.map(String).join(', ')]),
      );
      const style = parent.ownerDocument.defaultView.getComputedStyle(probe);
      for (const name of style) values[name] = style.getPropertyValue(name);
      probe.remove();

      return Object.fromEntries(
        Object.entries(values).filter(
          ([name]) => !/^(?:inset|top|left|right|bottom|pointer-events)|-origin$/u.test(name),
        ),
      );
    };
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument.head.append(
      Object.assign(frame.contentDocument.createElement('style'), { textContent: pageCss }),
    );
    const box = element.closest('[data-frame-box]');
    const all = {
      overlay: valuesIn(element.closest('.et-overlay-runtime-root')),
      page: valuesIn(box.querySelector('[data-free-body]')),
      alone: valuesIn(frame.contentDocument.body),
    };
    frame.remove();

    return all;
  }, css);

const differenceOf = (seen, wanted, names = Object.keys({ ...seen, ...wanted })) =>
  Object.fromEntries(
    names.filter((name) => seen[name] !== wanted[name]).map((name) => [name, [seen[name], wanted[name]]]),
  );

/** Pans the canvas at `scale` until the left edge of `box` is in view and `target` stands `y` px under the top of the window. */
const panTo = async ({ page, box, target, y, scale = 1 }) => {
  await page.evaluate((zoom) => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    view.zoomBy(zoom / view.scale());
  }, scale);
  await page.waitForTimeout(500);
  const [{ x: left }, { y: top }] = [await box.boundingBox(), await target.boundingBox()];
  await page.evaluate(
    ([dx, dy]) => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.tx.update((tx) => tx + dx);
      view.ty.update((ty) => ty + dy);
    },
    [340 - left, y - top],
  );
  await page.waitForTimeout(500);
};

const useFrame = async (page, box, { x, y }) => {
  if ((await box.getAttribute('data-operating')) !== null) return;
  await page.mouse.dblclick(x, y);
  await waitFor(async () => (await box.getAttribute('data-operating')) !== null, 'the frame in use', 10_000);
};

/** Clicks `opener`. A phone frame is never higher than the desktop frame beside it: what stands lower is scrolled into it with the wheel first. */
const openByHand = async ({ page, box, opener }) => {
  const at = await opener.boundingBox();
  const frame = await box.boundingBox();
  const below = at.y + at.height - frame.y - frame.height;
  const inView = below > 0 ? frame.y + frame.height - 100 : at.y + at.height / 2;
  await useFrame(page, box, { x: at.x + at.width + 40, y: inView });
  if (below > 0) {
    await page.mouse.move(at.x + at.width + 40, inView);
    await page.mouse.wheel(0, 2 * below + 100);
    await page.waitForTimeout(500);
  }
  const { x, y, width, height } = await opener.boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
};

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: what opens in an SDK overlay inherits what it would in a page alone in its window`,
    { timeout: 300_000 },
    async (t) => {
      const product = pageOf(files);
      const { page, canvas, shot, errors } = await openProduct(t, product);
      const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.oeffner').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      const faults = {};
      for (const device of BOTH) {
        const box = boxOf(device);
        for (const place of ['top', 'bottom']) {
          const opener = place === 'top' ? box.locator('.oeffner').first() : box.locator('.unten .oeffner');
          await panTo({ page, box, target: opener, y: place === 'top' ? 200 : 700 });
          await openByHand({ page, box, opener });
          const content = box.locator('.inhalt');
          await waitFor(() => content.isVisible(), `${device} ${place}: a click opens it`, 10_000);
          await page.waitForTimeout(700);
          const { overlay, page: inPage, alone } = await inheritedOf(content, product['pages/start/page.css']);
          assert.equal(alone['--eigen-farbe'], 'rgb(1, 2, 3)');
          const own = Object.keys(alone).filter((key) => key !== 'color-scheme');
          Object.assign(faults, {
            [`${device} ${place} page`]: differenceOf(overlay, inPage),
            [`${device} ${place} alone`]: differenceOf(overlay, alone, own),
          });
          await shot(`${name}-${device}-${place}`);
          await page.keyboard.press('Escape');
          await waitFor(async () => (await content.count()) === 0, `${device} ${place}: Escape closes it`, 10_000);
        }
        await page.keyboard.press('Escape');
        await waitFor(async () => (await box.getAttribute('data-operating')) === null, `${device} left`, 10_000);
      }
      const nothing = Object.fromEntries(Object.keys(faults).map((key) => [key, {}]));
      assert.deepEqual(faults, nothing);
      assert.deepEqual(errors, []);
    },
  );

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: what a component shown alone opens looks like on its page and stands in its frame`,
    { timeout: 300_000 },
    async (t) => {
      const component = Object.fromEntries(
        Object.entries(
          element('los', { name: 'Los', tag: 'div', html: OPENER, css: ':host { display: block; padding: 24px; }' }),
        ).map(([path, text]) => [
          path.replace(/^elements/u, 'components'),
          path.endsWith('.json') ? JSON.stringify({ name: 'Los', tag: 'div' }) : text,
        ]),
      );
      const { page, canvas, pick, shot, errors } = await openProduct(t, {
        ...files,
        ...component,
        'pages/start/page.html': `${files['pages/start/page.html']}<div studio-component-los></div>`,
        'pages/start/page.css': files['pages/start/page.css'] + LOOK,
      });
      await pick('Los');
      for (const device of BOTH) {
        const box = canvas().locator(`[data-frame-box="component-los:${device}"]`);
        const opener = box.locator('.oeffner');
        await waitFor(() => opener.isVisible(), `the component alone on ${device}`, 60_000);
        await page.waitForTimeout(1500);
        await panTo({ page, box, target: opener, y: 300 });
        await openByHand({ page, box, opener });
        const content = box.locator('.inhalt');
        await waitFor(() => content.isVisible(), `${device}: a click opens it`, 10_000);
        await page.waitForTimeout(700);
        await shot(`${name}-alone-${device}`);
        const { overlay, page: inPage } = await inheritedOf(content, '');
        assert.equal(overlay['--eigen-farbe'], 'rgb(1, 2, 3)');
        // Studio hides the rest of the page around a component shown alone.
        assert.deepEqual(differenceOf(overlay, { ...inPage, visibility: 'visible' }), {});
        const [inner, outer] = [await content.boundingBox(), await box.boundingBox()];
        const isInside =
          inner.x >= outer.x - 1 &&
          inner.y >= outer.y - 1 &&
          inner.x + inner.width <= outer.x + outer.width + 1 &&
          inner.y + inner.height <= outer.y + outer.height + 1;
        assert.ok(isInside, `${device}: ${JSON.stringify({ inner, outer })}`);
        await page.keyboard.press('Escape');
        await waitFor(async () => (await content.count()) === 0, `${device}: Escape closes it`, 10_000);
        await page.keyboard.press('Escape');
        await waitFor(async () => (await box.getAttribute('data-operating')) === null, `${device} left`, 10_000);
      }
      assert.deepEqual(errors, []);
    },
  );

const EDITS = {
  'its html': ['html', (text) => `${text}<p class="neu">Neu</p>`],
  'its class': [
    'component.ts',
    (text) => text.replace('export class Seite {', 'export class Seite { protected neu = 1;'),
  ],
};

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: an overlay open while an edit draws its page again closes with the old page and opens again`,
    { timeout: 300_000 },
    async (t) => {
      const product = pageOf(files);
      const { page, product: folder, canvas, shot, errors } = await openProduct(t, product);
      const box = canvas().locator('[data-frame-box="page:desktop"]');
      const opener = box.locator('.oeffner').first();
      const content = box.locator('.inhalt');
      const roots = box.locator('.et-overlay-runtime-root');
      await waitFor(() => opener.count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      await panTo({ page, box, target: opener, y: 200 });
      for (const [what, [ending, change]] of Object.entries(EDITS)) {
        await openByHand({ page, box, opener });
        await waitFor(() => content.isVisible(), `open before ${what}`, 10_000);
        await page.waitForTimeout(700);
        await box.locator('[data-free-body]').evaluate((body) => (body.dataset.alt = ''));
        const file = `pages/start/page.${ending}`;
        await writeFile(join(folder, file), change(product[file]));
        await waitFor(
          async () =>
            (ending === 'html' ? await box.locator('.neu').count() : !(await box.locator('[data-alt]').count())) &&
            (await box.locator('[data-ready]').count()),
          `the page after an edit of ${what}`,
          30_000,
        );
        await page.waitForTimeout(1500);
        await shot(`${name}-edit-${ending}`);
        assert.deepEqual([await roots.count(), await content.count()], [0, 0], what);
      }
      await openByHand({ page, box, opener });
      await waitFor(() => content.isVisible(), 'it opens again', 10_000);
      assert.equal(await roots.count(), 1);
      assert.deepEqual(errors, []);
    },
  );
