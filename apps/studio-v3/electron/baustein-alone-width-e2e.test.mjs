import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { partKindsOf } from './studio-part-markup.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_ALONE_WIDTH_SHOTS'];
const DEVICES = ['desktop', 'phone'];

const projectOf = async (dir, id) => {
  const product = join(dir, 'project/.ethlete/design', id);
  const file = join(PAGES, id, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((extension) => readFile(`${file}.${extension}`, 'utf8')),
  );
  const { files } = splitComponentFilesOf({ html, css, source }, { kindOf: partKindsOf(join(PAGES, id)) });
  await cp(join(PAGES, id), product, { recursive: true });
  await rm(join(product, 'pages'), { recursive: true });
  for (const shared of ['start', 'assets/fonts']) {
    await cp(join(checkedInCase, '.ethlete/design/tomflix', shared), join(product, shared), { recursive: true });
  }
  for (const [path, text] of Object.entries({ 'pages/start/page.component.ts': source, ...files })) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: id }));
  await writeFile(
    join(dirname(product), 'config.json'),
    JSON.stringify({ products: { [id]: { base: '@ethlete/components' } } }),
  );

  return join(dir, 'project');
};

/** The width of the first shown place of each component in the frame `frameId`, null for one the frame does not show. */
const widthsIn = (canvas, frameId, ids) =>
  canvas.locator(`[data-frame-id="${frameId}"][data-ready]`).evaluate(
    (frame, ids) =>
      Object.fromEntries(
        ids.map((id) => {
          const shown = [...frame.querySelectorAll(`[studio-component-${id}]`)].find(
            (element) => element.getClientRects().length,
          );

          return [id, shown ? shown.offsetWidth : null];
        }),
      ),
    ids,
  );

const PRODUCTS = [
  { id: 'lagerleitstand', shown: ['kennzahl', 'table', 'tbody', 'nav'] },
  { id: 'kaffee-shop', shown: ['karte', 'fuss'] },
];

for (const { id, shown } of PRODUCTS) {
  test(`a component of the split ${id} page is alone as wide as on its page`, { timeout: 600_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-alone-width-'));
    const project = await projectOf(dir, id);
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page.locator('et-select-option').filter({ hasText: id }).first().click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
    const canvas = await waitFor(
      async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
      'the canvas',
    );
    await canvas.locator('[data-frame-id="page:phone"][data-ready]').waitFor({ timeout: 60_000 });
    const onPage = {};
    for (const device of DEVICES) onPage[device] = await widthsIn(canvas, `page:${device}`, shown);
    const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
    const start = tree.locator('[role="treeitem"]').first();
    await waitFor(async () => (await start.getAttribute('aria-expanded')) !== null, 'the page row can open');
    if ((await start.getAttribute('aria-expanded')) === 'false') await start.locator('et-tree-marker').click();
    const pick = async (component) => {
      const titles = await tree
        .locator('.et-tree-node-label [title]')
        .evaluateAll((labels) => labels.map((label) => label.title));
      const row = titles.find((title) => title.toLowerCase().replaceAll(' ', '-') === component);
      assert.ok(row, `${component} in ${titles.join()}`);
      await tree
        .locator('.et-tree-node-label')
        .filter({ has: page.locator(`[title="${row}"]`) })
        .first()
        .click();
      await canvas
        .locator(`[data-frame-id="component-${component}:phone"][data-ready]`)
        .waitFor({ state: 'attached', timeout: 30_000 });
    };
    const differing = [];
    for (const component of shown) {
      await pick(component);
      for (const device of DEVICES) {
        const expected = onPage[device][component];
        const alone = (await widthsIn(canvas, `component-${component}:${device}`, [component]))[component];
        if (Math.abs((expected ?? 0) - (alone ?? 0)) > 1) differing.push({ component, device, expected, alone });
      }
      if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-${component}.png`) });
    }
    assert.deepEqual(differing, []);
  });
}
