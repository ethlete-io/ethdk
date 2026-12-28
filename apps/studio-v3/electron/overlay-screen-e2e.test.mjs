import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { pressVariant, ROUND, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, isSamePicture, openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const openers = (place) => `<div class="oeffner ${place}">
<button id="${place}-Hinweis" et-button type="button" (click)="oeffnen()">Hinweis</button>
<button id="${place}-Blatt" et-button type="button" [etSheetTrigger]="blatt">Blatt</button>
<div etOverlay mode="modal" role="dialog"><button id="${place}-Frage" et-button type="button" etOverlayTrigger>Frage</button><ng-template etOverlaySurface><p>Wirklich löschen?</p></ng-template></div>
<div etMenu><button id="${place}-Aktionen" et-button etMenuTrigger type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Archivieren</button></et-menu></ng-template></div></div>`;
const OPENERS_CSS =
  '\n.oeffner { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; }\n.unten { padding-top: 900px; }';
const TOP = `${openers('erste')}<ng-template #blatt><p>Filter wählen</p></ng-template>`;
const BOTTOM = `<section class="unten" data-section="unten" data-name="Unten">${openers('letzte')}</section>`;
const NOTE = `import { Component } from '@angular/core';
import { createOverlayOpener, defineOverlay, dialogOverlayStrategy } from '@ethlete/components';
@Component({ selector: 'app-hinweis', template: '<p>Gespeichert</p>' })
class Hinweis {}
`;
const NOTE_FIELDS = `export class Seite {
  private hinweis = createOverlayOpener(defineOverlay({ component: Hinweis, strategies: dialogOverlayStrategy() }));
  protected oeffnen() { this.hinweis.open(); }
`;
const ON_THE_SCREEN = { Hinweis: 'Gespeichert', Blatt: 'Filter wählen', Frage: 'Wirklich löschen?' };
const SCALE = 0.65;
const MENU_GAP = 10;
const SCREEN = { desktop: 800, phone: 844 };
/** How far under the top of the view the last row stands: at the lower edge of the device's screen, and of the canvas. */
const LOW_IN_VIEW = { 'screen edge': 730, 'view edge': 1290 };

const filesOf = async (id) => {
  const root = join(PAGES, id);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const page = join(root, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) => readFile(`${page}.${ending}`, 'utf8')),
  );

  return {
    ...files,
    'pages/start/page.html': html.replace('</header>', `${TOP}</header>`).replace('<footer', `${BOTTOM}<footer`),
    'pages/start/page.css': css + OPENERS_CSS,
    'pages/start/page.component.ts': NOTE + source.replace('export class Seite {\n', NOTE_FIELDS),
  };
};

const QUIET = 'ruhig';
/** `files` with a second variant beside the pressed one, in which nothing ever opens. */
const withQuietVariant = (files) => ({
  ...files,
  ...Object.fromEntries(
    Object.entries(files)
      .filter(([path]) => path.startsWith(`${ROUND}/seite.`))
      .map(([path, text]) => [path.replace('/seite.', `/${QUIET}.`), text]),
  ),
});

/** Where `element` and its backdrop stand in their frame, in the frame's own px, and the part of the frame in view. */
const placeOf = (element) =>
  element.evaluate((node) => {
    const box = node.closest('[data-frame-box]');
    const outer = box.getBoundingClientRect();
    const zoom = outer.width / box.offsetWidth;
    const inFrame = (rect) => ({
      top: Math.round((rect.top - outer.top) / zoom - box.clientTop),
      bottom: Math.round((rect.bottom - outer.top) / zoom - box.clientTop),
      left: Math.round((rect.left - outer.left) / zoom - box.clientLeft),
      right: Math.round((rect.right - outer.left) / zoom - box.clientLeft),
    });
    const backdrop = node.closest('.et-overlay-runtime-entry')?.querySelector('.et-overlay-runtime-backdrop');

    return {
      frame: box.dataset.frameBox,
      content: inFrame(node.getBoundingClientRect()),
      backdrop: backdrop ? inFrame(backdrop.getBoundingClientRect()) : null,
      view: { top: Math.round(-outer.top / zoom), bottom: Math.round((innerHeight - outer.top) / zoom) },
      screen: Math.round(parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100),
      height: box.clientHeight,
      width: box.clientWidth,
    };
  });

/** Waits until the press in `box` is over, what it opened ended its entrance and, with a `height`, the page is cut to it. */
const stands = (box, key, height) =>
  waitFor(
    () =>
      box.evaluate((node, cut) => {
        const opened = [...node.querySelectorAll('.et-overlay')];
        const isIn = opened.length > 0 && opened.every((pane) => pane.matches('.et-animation-enter-done'));

        return isIn && !node.inert && (cut === undefined || node.clientHeight === cut);
      }, height),
    `${key} stands`,
    20_000,
  );

/** A page on the canvas takes no pointer, so a hit test finds nothing in it. This changes no pixel. */
const HIT_TEST_CSS = `:is(#hit, [data-frame-box]) * { pointer-events: auto !important; }
:is(#hit, [data-canvas-hit-surface]) { pointer-events: none !important; }`;

/** Whether nothing cuts or covers a corner of `element`. */
const isSeenWhole = (element) =>
  element.evaluate((node, css) => {
    const style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
    const { left, right, top, bottom } = node.getBoundingClientRect();
    const corners = [left + 8, right - 8].flatMap((x) => [top + 4, bottom - 4].map((y) => [x, y]));

    const isWhole = corners.every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
    style.remove();

    return isWhole;
  }, HIT_TEST_CSS);

/** What is wrong with a place, in words; empty when the content stands on the screen the person sees. */
const faultsOf = ({ content, backdrop, view, height, width, screen }) => {
  const top = Math.max(0, Math.min(view.top, height - screen));
  const faults = {
    'not on the screen of the frame': content.top < top - 1 || content.bottom > top + screen + 1,
    'not in view': content.top < view.top - 1 || content.bottom > view.bottom + 1,
    'cut at the side': content.left < -1 || content.right > width + 1,
    'a part of the frame has no backdrop':
      !backdrop || backdrop.top > 0 || backdrop.left > 0 || backdrop.bottom < height || backdrop.right < width,
  };

  return Object.keys(faults).filter((fault) => faults[fault]);
};

for (const product of ['tischlerei', 'lagerleitstand'])
  test(
    `${product}: what opens over a page stands on the screen in view of its own frame`,
    { timeout: 300_000 },
    async (t) => {
      const {
        page,
        product: folder,
        canvas,
        shot,
        errors,
      } = await openProduct(t, withQuietVariant(withVariant(await filesOf(product))));
      const boxOf = (device) => canvas().locator(`[data-frame-box="${variantFrame(device)}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.letzte').count(), `the ${device} page`, 60_000).catch((error) => {
          throw new Error([error.message, ...errors].join('\n'));
        });
      await canvasFitted(page);
      await page.waitForTimeout(2000);
      const panBy = async (x, y) => {
        await page.evaluate(
          ([dx, dy]) => {
            const view = window.ng.getComponent(document.querySelector('et-canvas'));
            view.tx.update((tx) => tx + dx);
            view.ty.update((ty) => ty + dy);
          },
          [x, y],
        );
        await page.waitForTimeout(400);
      };
      /** Pans until `frameY` of the frame stands `below` px under the top of the canvas. */
      const panTo = async (box, { frameY, below }) => {
        const at = await box.evaluate((node) => {
          const { left, top, width } = node.getBoundingClientRect();

          return { left, top, zoom: width / node.offsetWidth };
        });
        await panBy(20 - at.left, below - frameY * at.zoom - at.top);
      };
      await page.evaluate((scale) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.zoomBy(scale / view.scale());
      }, SCALE);
      await page.waitForTimeout(800);
      const click = async (locator) => {
        const { x, y, width, height } = await locator.boundingBox();
        // Order: after a screenshot Chromium can give the next press to the iframe element, not to the page in it.
        await page.mouse.move(x + width / 2, y + height / 2, { steps: 12 });
        await page.waitForTimeout(200);
        await page.mouse.click(x + width / 2, y + height / 2);
      };
      const seen = {};
      const heights = {};
      const heightOf = ({ content }) => content.bottom - content.top;
      const wanted = {};
      /** The picture of the 200 px of `neighbour` next to `box`, with the canvas panned there and back. */
      const neighbourOf = async (box, neighbour, name) => {
        const view = await page.locator('et-canvas').boundingBox();
        const [own, before] = [await box.boundingBox(), await neighbour.boundingBox()];
        const isRight = before.x > own.x;
        const dx = isRight ? view.x + view.width - 250 - before.x : view.x + 250 - before.x - before.width;
        const isBeside = before.y < view.y + view.height - 400 && before.y + before.height > view.y + 400;
        const dy = isBeside ? 0 : view.y + 20 - before.y;
        await panBy(dx, dy);
        if (name) await shot(name);
        const at = await neighbour.boundingBox();
        const x = isRight ? at.x : at.x + at.width - 200;
        const picture = await page.screenshot({ clip: { x, y: Math.max(at.y, view.y) + 60, width: 200, height: 300 } });
        await panBy(-dx, -dy);

        return picture;
      };
      const menuIn = async ({ box, row, key, frame, name }) => {
        const trigger = row.getByRole('button', { name: 'Aktionen', exact: true });
        const menu = box.locator('et-menu');
        await waitFor(async () => (await menu.count()) === 1, `${key} opens`, 20_000);
        await stands(box, key);
        await shot(name);
        const [at, by] = [await placeOf(menu), await placeOf(trigger)];
        const gap = Math.max(at.content.top - by.content.bottom, by.content.top - at.content.bottom);
        const isWhole = await isSeenWhole(menu);
        t.diagnostic(`${key}: gap ${gap}, whole ${isWhole}, ${JSON.stringify([at.content, by.content, at.view])}`);
        seen[key] = { frame: at.frame, isAtItsTrigger: Math.abs(gap - MENU_GAP) <= 1, isWhole };
        wanted[key] = { frame, isAtItsTrigger: true, isWhole: true };
      };
      const openMarked = canvas().locator('.et-overlay-runtime-root');
      /** Opens what the button `name` of a row opens, the way a variant shows it on the canvas. */
      const pressMark = (place, name) => pressVariant(folder, `${place}-${name}`);
      let scrolledTo = 0;
      const closeAll = async (box, key) => {
        await pressVariant(folder);
        await waitFor(async () => !(await openMarked.count()), `${key} closes`, 20_000);
        await waitFor(() => box.locator('.letzte').count(), `${key}: the page again`, 20_000);
        const isBack = () =>
          box.locator('[data-frame-scroll]').evaluate((form, top) => Math.abs(form.scrollTop - top) <= 1, scrolledTo);
        await waitFor(isBack, `${key}: the scroll place`, 5000).catch(() => null);
        seen[`${key} closed`] = { isScrolledAsBefore: await isBack() };
        wanted[`${key} closed`] = { isScrolledAsBefore: true };
        await panBy(0, 1);
        await panBy(0, -1);
        await page.waitForTimeout(1000);
      };
      const opensAtItsTrigger = async (box, place, device, part) => {
        const key = `${device} ${part} Aktionen`;
        await pressMark(place, 'Aktionen');
        const row = box.locator(`.${place}`);
        await menuIn({ box, row, key, frame: variantFrame(device), name: `${product}-${device}-${part}-Aktionen` });
        await closeAll(box, key);
      };
      for (const device of BOTH) {
        const box = boxOf(device);
        const neighbour = canvas().locator(`[data-frame-box="r1:${QUIET}:${device}"]`);
        scrolledTo = 0;
        await panTo(box, { frameY: 0, below: 60 });
        for (const part of ['top', 'lower']) {
          const row = part === 'top' ? 'erste' : 'letzte';
          if (part === 'lower') {
            scrolledTo = await box
              .locator('[data-frame-scroll]')
              .evaluate(({ scrollHeight, clientHeight }) => scrollHeight - clientHeight);
            await page.evaluate(
              ([id, top]) => window.ng.getComponent(document.querySelector('et-canvas')).scrollFrame(id, top),
              [variantFrame(device), scrolledTo],
            );
            await page.waitForTimeout(400);
          }
          for (const [name, text] of Object.entries(ON_THE_SCREEN)) {
            const key = `${device} ${part} ${name}`;
            const content = box.getByText(text, { exact: true });
            await pressMark(row, name);
            await waitFor(async () => (await content.count()) === 1, `${key} opens`, 20_000);
            await stands(box, key, SCREEN[device]);
            await shot(`${product}-${device}-${part}-${name}`);
            const place = await placeOf(content);
            t.diagnostic(`${key}: ${JSON.stringify(place)}`);
            heights[`${device} ${part} ${name}`] = heightOf(place);
            const open = await neighbourOf(box, neighbour, `${product}-${device}-${part}-${name}-neighbour`);
            await panBy(0, -90);
            const moved = await placeOf(content);
            await panBy(0, 90);
            await closeAll(box, key);
            seen[key] = {
              frame: place.frame,
              faults: faultsOf(place),
              isHeld: moved.view.top !== place.view.top && moved.content.top === place.content.top,
              isNeighbourKept: isSamePicture(open, await neighbourOf(box, neighbour)),
            };
            wanted[key] = { frame: variantFrame(device), faults: [], isHeld: true, isNeighbourKept: true };
          }
          if (part === 'lower') {
            const { height, screen } = await placeOf(box.locator(`.${row}`));
            await panTo(box, { frameY: height - screen - 60, below: 0 });
          }
          await opensAtItsTrigger(box, row, device, part);
        }
        for (const [part, from] of Object.entries(LOW_IN_VIEW)) {
          const { content } = await placeOf(box.locator('.letzte'));
          await panTo(box, { frameY: content.top - from, below: 0 });
          await opensAtItsTrigger(box, 'letzte', device, part);
        }
        await panTo(box, { frameY: 0, below: 60 });
      }
      const tested = { page, canvas: canvas() };
      await panTo(boxOf('desktop'), { frameY: 0, below: 60 });
      await page.locator(`[data-chip="${variantFrame('desktop')}"] [role=button]`).click();
      for (const device of BOTH) {
        const box = await openPrototype(tested, device);
        const frame = await box.getAttribute('data-frame-box');
        for (const part of ['top', 'lower']) {
          const row = box.locator(part === 'top' ? '.erste' : '.letzte');
          await box
            .locator('[data-frame-scroll]')
            .evaluate((form, isTop) => (form.scrollTop = isTop ? 0 : form.scrollHeight), part === 'top');
          await page.waitForTimeout(400);
          for (const [name, text] of Object.entries(ON_THE_SCREEN)) {
            const key = `prototype ${device} ${part} ${name}`;
            const content = box.getByText(text, { exact: true });
            await click(row.getByRole('button', { name, exact: true }));
            await waitFor(async () => (await content.count()) === 1, `${key} opens`, 10_000);
            await page.mouse.move(5, 5);
            await stands(box, key);
            await shot(`${product}-${key.replaceAll(' ', '-')}`);
            const place = await placeOf(content);
            t.diagnostic(`${key}: ${JSON.stringify(place)}`);
            await page.keyboard.press('Escape');
            await waitFor(async () => (await content.count()) === 0, `${key} closes`, 10_000);
            await page.waitForTimeout(400);
            const onCanvas = heights[`${device} ${part} ${name}`];
            seen[key] = {
              frame: place.frame,
              faults: faultsOf(place),
              isAsHighAsOnCanvas: Math.abs(heightOf(place) - onCanvas) <= 1,
              isStillOpen: (await box.count()) === 1,
            };
            wanted[key] = { frame, faults: [], isAsHighAsOnCanvas: true, isStillOpen: true };
          }
          const key = `prototype ${device} ${part} Aktionen`;
          await click(row.getByRole('button', { name: 'Aktionen', exact: true }));
          await menuIn({ box, row, key, frame, name: `${product}-${key.replaceAll(' ', '-')}` });
          await page.keyboard.press('Escape');
          await waitFor(async () => !(await box.locator('et-menu').count()), `${key} closes`, 10_000);
        }
      }
      await leavePrototype(tested);
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
