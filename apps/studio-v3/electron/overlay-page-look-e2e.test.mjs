import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pressVariant, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, CLUB, element, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const openerOf = (id) =>
  `<div etOverlay mode="modal" role="dialog"><button id="${id}" class="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p class="inhalt">Wirklich senden?</p></ng-template></div>`;
const [OPENER, LOWER_OPENER] = [openerOf('oben'), openerOf('unten')];
const LOOK = `
:root { --eigen-wurzel: 7px; }
body { --eigen-farbe: rgb(1, 2, 3); font-size: 19px; line-height: 1.7; letter-spacing: 0.4px; word-spacing: 2px; font-weight: 500; font-style: italic; text-indent: 3px; cursor: help; }
.lang { height: 1500px; }`;
const PLACES = { top: 'oben', bottom: 'unten' };
const PRODUCTS = { shop: SHOP, club: CLUB };

const pageOf = (files) => ({
  ...files,
  'pages/start/page.html': `${OPENER}${files['pages/start/page.html']}<div class="lang"></div><div class="unten">${LOWER_OPENER}</div>`,
  'pages/start/page.css': files['pages/start/page.css'] + LOOK,
});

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

const openByHand = async ({ page, opener }) => {
  await opener.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const { x, y, width, height } = await opener.boundingBox();
  // Order: after a screenshot Chromium can give the next press to the iframe element, not to the page in it.
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 12 });
  await page.waitForTimeout(200);
  await page.mouse.click(x + width / 2, y + height / 2);
};

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: what opens in an SDK overlay inherits what it would in a page alone in its window`,
    { timeout: 300_000 },
    async (t) => {
      const product = pageOf(files);
      const { page, product: folder, canvas, shot, errors } = await openProduct(t, withVariant(product));
      const boxOf = (device) => canvas().locator(`[data-frame-box="${variantFrame(device)}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.oeffner').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      const faults = {};
      const compare = async (content, key, ownOfStudio = ['color-scheme']) => {
        const { overlay, page: inPage, alone } = await inheritedOf(content, product['pages/start/page.css']);
        assert.equal(alone['--eigen-farbe'], 'rgb(1, 2, 3)');
        const own = Object.keys(alone).filter((property) => !ownOfStudio.includes(property));
        Object.assign(faults, {
          [`${key} page`]: differenceOf(overlay, inPage),
          [`${key} alone`]: differenceOf(overlay, alone, own),
        });
        await shot(`${name}-${key.replaceAll(' ', '-')}`);
      };
      for (const device of BOTH) {
        const box = boxOf(device);
        const content = box.locator('.inhalt');
        for (const [place, id] of Object.entries(PLACES)) {
          const key = `${device} ${place}`;
          await panTo({ page, box, target: box.locator(`#${id}`), y: place === 'top' ? 200 : 700 });
          await pressVariant(folder, id);
          await waitFor(() => content.isVisible(), `${key}: the mark opens it`, 20_000);
          await page.waitForTimeout(1200);
          // On the canvas the cursor is the one of Studio's tool.
          await compare(content, key, ['color-scheme', 'cursor']);
          await pressVariant(folder);
          await waitFor(async () => (await content.count()) === 0, `${key}: without the mark it is closed`, 20_000);
          await waitFor(() => box.locator(`#${id}`).count(), `${key}: the page again`, 20_000);
          await page.waitForTimeout(1000);
        }
      }
      const tested = { page, canvas: canvas() };
      for (const device of BOTH) {
        const screen = await openPrototype(tested, device);
        const content = screen.locator('.inhalt');
        for (const [place, id] of Object.entries(PLACES)) {
          const key = `prototype ${device} ${place}`;
          await openByHand({ page, opener: screen.locator(`#${id}`) });
          await waitFor(() => content.isVisible(), `${key}: a click opens it`, 10_000);
          await page.waitForTimeout(700);
          await compare(content, key);
          await page.keyboard.press('Escape');
          await waitFor(async () => (await content.count()) === 0, `${key}: Escape closes it`, 10_000);
          assert.equal(await screen.count(), 1, `${key}: Escape does not leave the prototype`);
        }
      }
      await leavePrototype(tested);
      const nothing = Object.fromEntries(Object.keys(faults).map((key) => [key, {}]));
      assert.deepEqual(faults, nothing);
      assert.deepEqual(errors, []);
    },
  );

const SIZE = { width: 340, height: 420 };
const ALONE = {
  'an SDK overlay': OPENER,
  'a native modal': `<button class="oeffner" type="button" (click)="fenster.showModal()">Los</button><dialog #fenster><p class="inhalt">Wirklich senden?</p></dialog>`,
};
const ALONE_CSS = `:host { display: block; width: 160px; padding: 24px; } .inhalt { box-sizing: border-box; width: ${SIZE.width}px; height: ${SIZE.height}px; margin: 0; }`;
/** The boxes of `content`, of its frame and of the page in it, in the px of the frame at any scale. */
const placesOf = async (box, content) => {
  const outer = await box.boundingBox();
  const zoom = outer.width / (await box.evaluate(({ offsetWidth }) => offsetWidth));
  const inPx = (rect) => Object.fromEntries(Object.entries(rect).map(([side, value]) => [side, value / zoom]));

  return {
    inner: inPx(await content.boundingBox()),
    outer: inPx(outer),
    ground: inPx(await box.locator('[data-free-body]').boundingBox()),
  };
};
const SCREENS = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

for (const [name, files] of Object.entries(PRODUCTS))
  for (const [what, html] of Object.entries(ALONE))
    test(
      `${name}: ${what} a component shown alone opens looks like on its page and has the screen of its device`,
      { timeout: 300_000 },
      async (t) => {
        const component = Object.fromEntries(
          Object.entries(element('los', { name: 'Los', tag: 'div', html, css: ALONE_CSS })).map(([path, text]) => [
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
        const tested = { page, canvas: canvas() };
        for (const device of BOTH) {
          const alone = canvas().locator(`[data-frame-box="component-los:${device}"] .oeffner`);
          await waitFor(() => alone.isVisible(), `the component alone on ${device}`, 60_000);
        }
        await page.waitForTimeout(1500);
        for (const device of BOTH) {
          const box = await openPrototype(tested, device);
          const opener = box.locator('.oeffner');
          await waitFor(() => opener.isVisible(), `the component in the prototype on ${device}`, 10_000);
          const sizeOf = () => box.evaluate(({ clientWidth: width, clientHeight: height }) => ({ width, height }));
          const closed = await sizeOf();
          await openByHand({ page, opener });
          const content = box.locator('.inhalt');
          await waitFor(() => content.isVisible(), `${device}: a click opens it`, 10_000);
          await page.waitForTimeout(700);
          await shot(`${name}-alone-${what.split(' ')[1]}-${device}`);
          if (html === OPENER) {
            const { overlay, page: inPage } = await inheritedOf(content, '');
            assert.equal(overlay['--eigen-farbe'], 'rgb(1, 2, 3)');
            // Studio hides the rest of the page around a component shown alone.
            assert.deepEqual(differenceOf(overlay, { ...inPage, visibility: 'visible' }), {});
          }
          const { inner, outer, ground } = await placesOf(box, content);
          const isInside =
            inner.x >= outer.x - 1 &&
            inner.y >= outer.y - 1 &&
            inner.x + inner.width <= outer.x + outer.width + 1 &&
            inner.y + inner.height <= outer.y + outer.height + 1;
          assert.ok(isInside, `${device}: ${JSON.stringify({ inner, outer })}`);
          const isCovered = ground.y + ground.height >= outer.y + outer.height - 2;
          assert.ok(isCovered, `${device}: the page lies behind all of it: ${JSON.stringify({ ground, outer })}`);
          assert.deepEqual(
            { width: Math.round(inner.width), height: Math.round(inner.height) },
            SIZE,
            `${device}: it has the size it asks for`,
          );
          assert.deepEqual(await sizeOf(), SCREENS[device], `${device}: the frame has the screen of the device`);
          await page.keyboard.press('Escape');
          await waitFor(async () => !(await content.isVisible()), `${device}: Escape closes it`, 10_000);
          await page.waitForTimeout(700);
          assert.deepEqual(await sizeOf(), closed, `${device}: the frame is as before`);
          assert.equal(await box.count(), 1, `${device}: Escape does not leave the prototype`);
        }
        await leavePrototype(tested);
        assert.deepEqual(errors, []);
      },
    );

const LEAVING = `<button class="oeffner" type="button" command="show-modal" commandfor="fenster">Los</button><dialog id="fenster" class="fenster"><p class="inhalt">Wirklich senden?</p><button class="zu" type="button" command="close" commandfor="fenster">Zu</button></dialog>`;
const LEAVING_CSS = `
.fenster { margin: auto; opacity: 0; transition: opacity 600ms, overlay 600ms allow-discrete, display 600ms allow-discrete; }
.fenster:modal { opacity: 1; }
.fenster::backdrop { background: rgb(0 0 0 / 0%); transition: background-color 600ms; }
.fenster:modal::backdrop { background: rgb(0 0 0 / 60%); }`;

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: a native modal opened by a command stands in its own frame and stays in its place while it fades out`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${LEAVING}${files['pages/start/page.html']}`,
        'pages/start/page.css': files['pages/start/page.css'] + LEAVING_CSS,
      });
      for (const device of BOTH)
        await waitFor(
          () => canvas().locator(`[data-frame-box="page:${device}"] .oeffner`).count(),
          `the ${device} page`,
          60_000,
        );
      await page.waitForTimeout(2000);
      const tested = { page, canvas: canvas() };
      for (const device of BOTH) {
        const box = await openPrototype(tested, device);
        const opener = box.locator('.oeffner');
        await openByHand({ page, opener });
        const dialog = box.locator('.fenster');
        await waitFor(() => dialog.isVisible(), `${device}: the command opens the dialog of its own frame`, 10_000);
        await page.waitForTimeout(900);
        await shot(`${name}-command-${device}`);
        const [inner, outer] = [await dialog.boundingBox(), await box.boundingBox()];
        const middle = ({ x, width }) => x + width / 2;
        assert.ok(Math.abs(middle(inner) - middle(outer)) <= 1, `${device}: ${JSON.stringify({ inner, outer })}`);
        const seen = dialog.evaluate(async (element) => {
          const placeOf = () => {
            const { left, top } = element.getBoundingClientRect();
            const backdrop = element.nextElementSibling?.localName === 'studio-backdrop';

            return JSON.stringify([Math.round(left), Math.round(top), backdrop]);
          };
          const places = new Set([placeOf()]);
          const opacities = [];
          await new Promise((done) => {
            element.addEventListener('close', done, { once: true });
          });
          while (element.checkVisibility()) {
            places.add(placeOf());
            opacities.push(Number(getComputedStyle(element).opacity));
            await new Promise(requestAnimationFrame);
          }

          return { places: [...places], isFading: opacities.some((opacity) => opacity > 0 && opacity < 1) };
        });
        const at = await box.locator('.zu').boundingBox();
        await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
        const { places, isFading } = await seen;
        assert.equal(isFading, true, `${device}: it fades out`);
        assert.equal(places.length, 1, `${device}: ${places.join(' ')}`);
        await page.waitForTimeout(300);
        const left = box.locator('studio-backdrop, [data-studio-modal], [data-design-host] [inert]');
        assert.equal(await left.count(), 0, 'nothing is left behind');
      }
      await leavePrototype(tested);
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
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .oeffner').count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      const box = await openPrototype({ page, canvas: canvas() });
      const opener = box.locator('.oeffner').first();
      const content = box.locator('.inhalt');
      const roots = box.locator('.et-overlay-runtime-root');
      for (const [what, [ending, change]] of Object.entries(EDITS)) {
        await openByHand({ page, opener });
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
      await openByHand({ page, opener });
      await waitFor(() => content.isVisible(), 'it opens again', 10_000);
      assert.equal(await roots.count(), 1);
      assert.deepEqual(errors, []);
    },
  );
