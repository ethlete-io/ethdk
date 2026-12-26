import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, isSamePicture, openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const openers = (place) => `<div class="oeffner ${place}">
<button et-button type="button" (click)="oeffnen()">Hinweis</button>
<button et-button type="button" [etSheetTrigger]="blatt">Blatt</button>
<div etOverlay mode="modal" role="dialog"><button et-button type="button" etOverlayTrigger>Frage</button><ng-template etOverlaySurface><p>Wirklich löschen?</p></ng-template></div>
<div etMenu><button et-button etMenuTrigger type="button">Aktionen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Archivieren</button></et-menu></ng-template></div></div>`;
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

/** Whether nothing cuts or covers a corner of `element`. */
const isSeenWhole = (element) =>
  element.evaluate((node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    const corners = [left + 8, right - 8].flatMap((x) => [top + 4, bottom - 4].map((y) => [x, y]));

    return corners.every(([x, y]) => node.contains(document.elementFromPoint(x, y)));
  });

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
      const { page, canvas, shot, errors } = await openProduct(t, await filesOf(product));
      const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.letzte').count(), `the ${device} page`, 60_000).catch((error) => {
          throw new Error([error.message, ...errors].join('\n'));
        });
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
      const wanted = {};
      /** The picture of the 200 px of `neighbour` next to `box`, with the canvas panned there and back. */
      const neighbourOf = async (box, neighbour, name) => {
        const view = await page.locator('et-canvas').boundingBox();
        const [own, before] = [await box.boundingBox(), await neighbour.boundingBox()];
        const isRight = before.x > own.x;
        const dx = isRight ? view.x + view.width - 250 - before.x : view.x + 250 - before.x - before.width;
        await panBy(dx, 0);
        if (name) await shot(name);
        const at = await neighbour.boundingBox();
        const x = isRight ? at.x : at.x + at.width - 200;
        const picture = await page.screenshot({ clip: { x, y: Math.max(at.y, view.y) + 60, width: 200, height: 300 } });
        await panBy(-dx, 0);

        return picture;
      };
      const opensAtItsTrigger = async (box, row, device, part) => {
        const key = `${device} ${part} Aktionen`;
        const trigger = row.getByRole('button', { name: 'Aktionen', exact: true });
        const menu = canvas().locator('et-menu');
        await click(trigger);
        await waitFor(async () => (await menu.count()) === 1, `${key} opens`, 10_000);
        await page.waitForTimeout(600);
        await shot(`${product}-${device}-${part}-Aktionen`);
        const [at, by] = [await placeOf(menu), await placeOf(trigger)];
        const gap = Math.max(at.content.top - by.content.bottom, by.content.top - at.content.bottom);
        const isWhole = await isSeenWhole(menu);
        t.diagnostic(`${key}: gap ${gap}, whole ${isWhole}, ${JSON.stringify([at.content, by.content, at.view])}`);
        seen[key] = { frame: at.frame, isAtItsTrigger: Math.abs(gap - MENU_GAP) <= 1, isWhole };
        wanted[key] = { frame: `page:${device}`, isAtItsTrigger: true, isWhole: true };
        await page.keyboard.press('Escape');
        await waitFor(async () => (await menu.count()) === 0, `${key} closes`, 10_000);
      };
      for (const device of BOTH) {
        const box = boxOf(device);
        const neighbour = boxOf(BOTH.find((other) => other !== device));
        await panTo(box, { frameY: 0, below: 60 });
        const first = await box.locator('.erste').boundingBox();
        await page.mouse.dblclick(first.x + 3, first.y + 3);
        await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);
        for (const part of ['top', 'lower']) {
          const row = box.locator(part === 'top' ? '.erste' : '.letzte');
          if (part === 'lower') {
            await box.locator('[data-frame-scroll]').evaluate((form) => (form.scrollTop = form.scrollHeight));
            await page.waitForTimeout(400);
            const { height, screen } = await placeOf(row);
            await panTo(box, { frameY: height - screen - 60, below: 0 });
          }
          for (const [name, text] of Object.entries(ON_THE_SCREEN)) {
            const key = `${device} ${part} ${name}`;
            const content = canvas().getByText(text, { exact: true });
            await click(row.getByRole('button', { name, exact: true }));
            await waitFor(async () => (await content.count()) === 1, `${key} opens`, 10_000);
            await page.mouse.move(5, 5);
            await page.waitForTimeout(900);
            await shot(`${product}-${device}-${part}-${name}`);
            const place = await placeOf(content);
            t.diagnostic(`${key}: ${JSON.stringify(place)}`);
            const open = await neighbourOf(box, neighbour, `${product}-${device}-${part}-${name}-neighbour`);
            await panBy(0, -90);
            const moved = await placeOf(content);
            await panBy(0, 90);
            await page.keyboard.press('Escape');
            await waitFor(async () => (await content.count()) === 0, `${key} closes`, 10_000);
            await page.waitForTimeout(400);
            seen[key] = {
              frame: place.frame,
              faults: faultsOf(place),
              isHeld: moved.view.top !== place.view.top && moved.content.top === place.content.top,
              isNeighbourKept: isSamePicture(open, await neighbourOf(box, neighbour)),
            };
            wanted[key] = { frame: `page:${device}`, faults: [], isHeld: true, isNeighbourKept: true };
          }
          await opensAtItsTrigger(box, row, device, part);
        }
        for (const [part, from] of Object.entries(LOW_IN_VIEW)) {
          const row = box.locator('.letzte');
          const { content } = await placeOf(row);
          await panTo(box, { frameY: content.top - from, below: 0 });
          await opensAtItsTrigger(box, row, device, part);
        }
        await page.keyboard.press('Escape');
        await waitFor(async () => (await box.getAttribute('data-operating')) === null, 'Escape ends the use');
      }
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
