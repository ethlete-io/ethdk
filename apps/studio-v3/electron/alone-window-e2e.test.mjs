import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const MARGIN = 24;

const inWindow = (files, { at, id, name, html, css, windowCss }) => ({
  ...files,
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: css,
  [`components/${id}/${id}.component.ts`]: `export class ${name} {}`,
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag: 'div' }),
  [`elements/${at}/${at}.html`]: `${files[`elements/${at}/${at}.html`]}<button type="button" (click)="fenster.showModal()">Mehr dazu</button><dialog #fenster><div studio-component-${id}></div><button type="button" (click)="fenster.close()">Zu</button></dialog>`,
  [`elements/${at}/${at}.css`]: `${files[`elements/${at}/${at}.css`]} ${windowCss}`,
});

const TIPP = {
  at: 'regal',
  id: 'bruehtipp',
  name: 'Bruehtipp',
  html: '<h3>Tipp zum Brühen</h3><p>Mit 94 Grad aufgießen.</p>',
  css: ':host { display: block; padding: 24px; background: rgb(226, 206, 170); } h3 { margin: 0; font-size: 24px; } p { font-size: 18px; }',
  windowCss: '',
};
const ANFAHRT = {
  at: 'verein',
  id: 'anfahrt',
  name: 'Anfahrt',
  html: `<h3>So kommst du her</h3><p>Bus 12 bis Sportpark.</p>`,
  css: ':host { display: block; } h3 { margin: 0; font-size: 28px; } p { font-size: 18px; }',
  windowCss:
    'dialog { width: 460px; padding: 6px 10px; border: 5px solid rgb(200, 30, 40); border-radius: 20px; box-shadow: 0 0 12px rgb(0, 0, 0); }',
};

const PRODUCTS = [
  { key: 'shop', files: inWindow(SHOP, TIPP), ...TIPP },
  { key: 'club', files: inWindow(CLUB, ANFAHRT), ...ANFAHRT },
];

const drawnAlone = async (app, { name, id }) => {
  const { page, canvas, framesOf } = app;
  await waitFor(() => canvas()?.locator('[data-frame-id="page:phone"][data-ready]').count(), 'the page');
  await componentRowsIn(page, name).first().click();
  const frames = await waitFor(async () => {
    const own = (await framesOf()).filter((frame) => frame.id.startsWith('drawing-') && frame.ready);

    return own.length && own;
  }, 'the component alone');
  await page.waitForTimeout(1500);
  const frame = canvas().locator(`[data-frame-box="${frames[0].id}"]`);

  return { frame, component: frame.locator(`[studio-component-${id}]`).filter({ visible: true }).first() };
};

for (const { key, files, id, name } of PRODUCTS) {
  test(
    `${key}: alone, nothing of the window but its ground is around the component`,
    { timeout: 280_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { frame, component } = await drawnAlone(app, { id, name });
      const ground = await component.evaluate((element) => getComputedStyle(element.closest('dialog')).backgroundColor);
      const box = await component.boundingBox();
      const outer = await frame.boundingBox();
      const zoom = box.width / (await component.evaluate((element) => element.offsetWidth));
      const image = PNG.sync.read(await app.page.screenshot());
      const colorAt = (x, y) => {
        const at = (Math.round(y) * image.width + Math.round(x)) * 4;

        return `rgb(${[...image.data.subarray(at, at + 3)].join(', ')})`;
      };
      const [centerX, centerY] = [box.x + box.width / 2, box.y + box.height / 2];
      const around = [2, 6, 10, 14, 18, 21].flatMap((px) => [
        ['left', px, colorAt(box.x - px * zoom, centerY)],
        ['right', px, colorAt(box.x + box.width + px * zoom, centerY)],
        ['above', px, colorAt(centerX, box.y - px * zoom)],
        ['below', px, colorAt(centerX, box.y + box.height + px * zoom)],
      ]);
      await app.shot(`alone-room-${key}`);
      assert.deepEqual(
        around.filter(([, , color]) => color !== ground),
        [],
        'the room around it is the ground of the window',
      );
      const room = [
        box.x - outer.x,
        box.y - outer.y,
        outer.x + outer.width - box.x - box.width,
        outer.y + outer.height - box.y - box.height,
      ];
      assert.ok(
        room.every((one) => Math.abs(one / zoom - MARGIN) <= 2),
        `the same room on all sides: ${room.map((one) => one / zoom).join(', ')}`,
      );
    },
  );
}
