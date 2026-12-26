import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PRODUCTS = [
  { id: 'tischlerei', tag: 'dialog', opens: 'fenster.showModal()', theme: 'etProvideSurface', state: '[open]' },
  { id: 'lagerleitstand', tag: 'aside', opens: "offen.set('ja')", theme: 'etProvideColor', state: '[data-offen="ja"]' },
];
const filesOf = async ({ id, tag, opens, theme, state }) => {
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
  const own = `<button type="button" class="oeffner" (click)="${opens}">Mehr</button>
<${tag} #fenster ${theme} [attr.data-offen]="offen()">Inhalt</${tag}>`;

  return {
    ...files,
    'pages/start/page.html': `${html.replace('</header>', `${own}</header>`)}`,
    'pages/start/page.css': `${css}
aside { display: none; }
${tag}${state} { display: block; animation: hinein 900ms linear; }
@keyframes hinein { from { translate: 0 80px; } }`,
    'pages/start/page.component.ts': source.replace(
      'export class Seite {',
      "export class Seite {\n  protected offen = signal('');",
    ),
  };
};

for (const product of PRODUCTS)
  test(`${product.id}: what a person opens moves as designed`, { timeout: 280_000 }, async (t) => {
    const { page, canvas } = await openProduct(t, await filesOf(product));
    await waitFor(() => canvas()?.locator('[data-frame-box="page:phone"] .oeffner').count(), 'the page');
    await page.waitForTimeout(2000);
    const view = (change) =>
      page.evaluate(({ zoom, x = 0, y = 0 }) => {
        const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
        if (zoom) canvasView.zoomBy(zoom / canvasView.scale());
        canvasView.tx.update((tx) => tx + x);
        canvasView.ty.update((ty) => ty + y);
      }, change);
    await view({ zoom: 0.65 });
    await page.waitForTimeout(700);
    const box = canvas().locator('[data-frame-box="page:phone"]');
    const at = await box.boundingBox();
    await view({ x: 450 - at.x, y: 150 - at.y });
    await page.waitForTimeout(400);
    const opener = await box.locator('.oeffner').boundingBox();
    await page.mouse.dblclick(opener.x - 3, opener.y + opener.height + 3);
    await waitFor(async () => (await box.getAttribute('data-operating')) !== null, 'the frame in use');
    await box
      .locator(product.tag)
      .last()
      .evaluate((element) => {
        globalThis.moved = 0;
        const look = () => {
          globalThis.moved += element.getAnimations().some(({ playState }) => playState === 'running') ? 1 : 0;
          requestAnimationFrame(look);
        };
        look();
      });
    await page.mouse.move(opener.x + opener.width / 2, opener.y + opener.height / 2, { steps: 12 });
    await page.waitForTimeout(200);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(1200);
    const moved = await canvas().evaluate(() => globalThis.moved);
    assert.ok(moved > 5, `${moved} moving frames`);
  });
