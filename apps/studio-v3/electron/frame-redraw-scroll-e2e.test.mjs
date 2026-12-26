import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const ROUND = 'pages/start/layouts-round-1';
const ENDINGS = ['html', 'css', 'component.ts'];
const OPENER = `<div etOverlay mode="modal" role="dialog"><button id="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p>Wirklich senden?</p><button et-button type="button">Ja</button></ng-template></div>`;
const heightOf = (height) => `@media (max-width: 600px) { body { padding-bottom: ${height}px; } }`;

const CASES = [
  { name: 'shop', files: SHOP, element: 'regal', component: 'sorte' },
  { name: 'club', files: CLUB, element: 'spieltag', component: 'spiel' },
];

/**
 * Notes the place of a frame as each picture shows it. The canvas may make its own observers later in the same frame and
 * set the place in them, so only an observer started from the first one's callback reads what is painted.
 */
const record = (box) =>
  box.evaluate((node) => {
    const scroller = node.querySelector('[data-frame-scroll]');
    const probe = document.body.appendChild(document.createElement('i'));
    const inner = probe.appendChild(document.createElement('b'));
    const places = [];
    let isOn = true;
    const observeOnce = (element, seen) => {
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        seen();
      });
      observer.observe(element);
    };
    const note = () => {
      const place = [Math.round(scroller.scrollTop), scroller.scrollHeight - scroller.clientHeight];
      if (JSON.stringify(place) !== JSON.stringify(places.at(-1))) places.push(place);
    };
    const step = () => {
      if (!isOn) return probe.remove();
      observeOnce(probe, () => observeOnce(inner, note));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    window.stopRecord = () => {
      isOn = false;

      return places;
    };
  });

for (const { name, files, element, component } of CASES)
  test(`a page scrolled down stays there while it is drawn again (${name})`, { timeout: 420_000 }, async (t) => {
    const css = files['pages/start/page.css'];
    const start = {
      ...files,
      'pages/start/page.html': `${files['pages/start/page.html']}${OPENER}`,
      'pages/start/page.css': `${css} ${heightOf(1600)}`,
    };
    const { page, product, canvas, shot } = await openProduct(t, start);
    await page.setViewportSize({ width: 2000, height: 1200 });
    const boxOf = (id) => canvas().locator(`[data-frame-box="${id}"]`);
    const write = (path, text) => writeFile(join(product, path), text);
    const faults = {};
    let stand = 0;
    const redraw = async (key, { id, path, text, drawn, arg }) => {
      const box = boxOf(id);
      await record(box);
      await write(path, text);
      await waitFor(() => box.evaluate(drawn, arg), `${key} is drawn`, 60_000);
      await page.waitForTimeout(2500);
      const places = await canvas().evaluate(() => window.stopRecord());
      await shot(`redraw-${name}-${key}`);
      if (places.some(([top, max]) => Math.abs(top - Math.min(stand, max)) > 1)) faults[key] = places;
    };
    const scrollDown = async (id) => {
      await waitFor(() => boxOf(id).locator('[data-ready]').count(), id, 90_000);
      await page.waitForTimeout(2500);
      await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).fit());
      await page.waitForTimeout(600);
      await dragScrollbar(page, { frame: boxOf(id), distance: 700 });
      await page.waitForTimeout(600);
      stand = await boxOf(id)
        .locator('[data-frame-scroll]')
        .evaluate((scroller) => Math.round(scroller.scrollTop));
      assert.ok(stand > 300, `${id} is scrolled to ${stand}`);
    };
    /** Everything the agent can change below a frame; `mark` stands in the page once the change is drawn. */
    const edit = async (id, folder, stem) => {
      const mark = id.split(':')[0];
      const source = files['pages/start/page.component.ts'].replace(/Frisch geröstet|Nord/u, `Code ${mark}`);
      const markup = (path, text) => ({ path, text: `${text}<p>${path} ${mark}</p>`, shown: `${path} ${mark}` });
      const [elementHtml, componentHtml] = [
        `elements/${element}/${element}.html`,
        `components/${component}/${component}.html`,
      ];
      const changes = {
        page: markup(`${folder}/${stem}.html`, start['pages/start/page.html']),
        code: { path: `${folder}/${stem}.component.ts`, text: source, shown: `Code ${mark}` },
        element: markup(elementHtml, files[elementHtml]),
        component: markup(componentHtml, files[componentHtml]),
      };
      for (const [key, { shown, ...change }] of Object.entries(changes))
        await redraw(`${mark}-${key}`, {
          ...change,
          id,
          drawn: (node, text) => node.innerText.includes(text),
          arg: shown,
        });
    };
    const pageId = 'page:phone';
    await scrollDown(pageId);
    await edit(pageId, 'pages/start', 'page');

    await mkdir(join(product, ROUND), { recursive: true });
    for (const ending of ENDINGS) await write(`${ROUND}/seite.${ending}`, start[`pages/start/page.${ending}`]);
    const jsonOf = (press) => JSON.stringify({ name: 'Variante', why: 'Weil.', press });
    await write(`${ROUND}/seite.json`, jsonOf([]));
    const variantId = 'r1:seite:phone';
    await scrollDown(variantId);
    await edit(variantId, ROUND, 'seite');
    for (const isOpen of [true, false])
      await redraw(isOpen ? 'opened' : 'closed', {
        id: variantId,
        path: `${ROUND}/seite.json`,
        text: jsonOf(isOpen ? ['oeffner'] : []),
        drawn: (node, wanted) => node.innerText.includes('Wirklich senden?') === wanted,
        arg: isOpen,
      });
    const roomIs = (node, [from, to]) => {
      const { scrollHeight, clientHeight } = node.querySelector('[data-frame-scroll]');

      return scrollHeight - clientHeight > from && scrollHeight - clientHeight < to;
    };
    for (const [key, height, arg] of [
      ['shorter', 300, [100, stand]],
      ['longer', 1600, [stand, Infinity]],
    ])
      await redraw(key, {
        id: variantId,
        path: `${ROUND}/seite.css`,
        text: `${css} ${heightOf(height)}`,
        drawn: roomIs,
        arg,
      });
    assert.deepEqual(faults, {}, JSON.stringify(faults));
  });
