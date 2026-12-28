import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasFitted } from './canvas-app.mjs';

const PAGES = fileURLToPath(new URL('./split-pages', import.meta.url));
export const SCALE = 0.65;
const LINES = Array.from({ length: 40 }, (_, index) => `<li>Zeile ${index + 1}</li>`).join('');
const opener = (place) =>
  `<button id="${place}" type="button" class="oeffner ${place}" (click)="fenster.showModal()">Fenster öffnen</button>`;
const TOP = `${opener('erste')}
<dialog #fenster class="fenster" (click)="$event.target === fenster ? fenster.close('daneben') : null" (cancel)="spur.set(spur() + 'cancel ')" (close)="spur.set(spur() + 'close:' + fenster.returnValue + ' ')">
<form method="dialog"><input aria-label="Suchwort" /><button value="fertig">Fertig</button><button type="button" (click)="fenster.close('knopf')">Zu</button><button type="button" (click)="zweites.showModal()">Weiter</button></form><ul>${LINES}</ul></dialog>
<dialog #zweites class="zweites"><p>Noch eins</p><button type="button" (click)="zweites.close()">Zurück</button></dialog>
<output class="spur" hidden>{{ spur() }}</output>`;
const BOTTOM = `<section class="unten" data-section="unten" data-name="Unten">${opener('letzte')}</section>`;
const CSS = `
.unten { padding-top: 900px; }
.halter { position: sticky; top: 0; z-index: 3; backdrop-filter: blur(4px); }
.fenster { box-sizing: border-box; padding: 16px; background: rgb(255, 255, 255); color: rgb(0, 0, 0); }
.fenster::backdrop { background: rgb(200 0 0 / 60%); }
.fenster:modal { border: 4px solid rgb(0, 0, 200); }
.zweites { margin: auto; background: rgb(255, 255, 255); }`;
export const PRODUCTS = [
  {
    id: 'tischlerei',
    holder: '<header class="kopf',
    ownCss: '.fenster { width: 80%; height: 50vh; margin: auto; }',
    place: ({ width, height }) => ({ left: width * 0.1, right: width * 0.9, top: height / 4, bottom: height * 0.75 }),
  },
  {
    id: 'lagerleitstand',
    holder: '<header class="werkzeuge',
    ownCss: '.fenster { inset: 0 0 0 auto; width: 300px; height: 100%; max-height: none; margin: 0; }',
    place: ({ width, height }) => ({ left: width - 300, right: width, top: 0, bottom: height }),
  },
];

export const filesOf = async ({ id, holder, ownCss }) => {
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
  assert.ok(html.includes(holder));

  return {
    ...files,
    'pages/start/page.html': html
      .replace('</header>', `${TOP}</header>`)
      .replace('<footer', `${BOTTOM}<footer`)
      .replace(holder, `${holder} halter`),
    'pages/start/page.css': css + CSS + ownCss,
    'pages/start/page.component.ts': source.replace(
      'export class Seite {',
      "export class Seite {\n  protected spur = signal('');",
    ),
  };
};

/** Where `locator` stands on the screen of its frame, in the pixels of the page. */
export const placeOf = (locator) =>
  locator.evaluate((node) => {
    const box = node.closest('[data-frame-box]');
    const [inner, outer] = [node, box].map((element) => element.getBoundingClientRect());
    const zoom = outer.width / box.offsetWidth;
    const height = parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100;
    const left = outer.left / zoom + box.clientLeft;
    const frameTop = outer.top / zoom + box.clientTop;
    const top = frameTop + Math.max(0, Math.min(-frameTop, box.clientHeight - height));

    return {
      left: inner.left / zoom - left,
      right: inner.right / zoom - left,
      top: inner.top / zoom - top,
      bottom: inner.bottom / zoom - top,
      border: getComputedStyle(node).borderTopColor,
      width: box.clientWidth,
      height,
      frameHeight: box.clientHeight,
      held: box.style.getPropertyValue('--studio-screen-top'),
    };
  });

export const handOf = (page) => {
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
  const panTo = async (box, { frameY, below }) => {
    const at = await box.evaluate((node) => {
      const { left, top, width } = node.getBoundingClientRect();

      return { left, top, zoom: width / node.offsetWidth };
    });
    await panBy(20 - at.left, below - frameY * at.zoom - at.top);
  };
  const zoomTo = async (wanted) => {
    await canvasFitted(page);
    await page.evaluate((scale) => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.zoomBy(scale / view.scale());
    }, wanted);
    await page.waitForTimeout(800);
  };
  const pressAt = async (x, y) => {
    // Order: after a screenshot Chromium can give the next press to the iframe element, not to the page in it.
    await page.mouse.move(x, y, { steps: 12 });
    await page.waitForTimeout(200);
    await page.mouse.click(x, y);
  };
  const click = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    await pressAt(x + width / 2, y + height / 2);
  };

  return { panBy, panTo, zoomTo, pressAt, click };
};
