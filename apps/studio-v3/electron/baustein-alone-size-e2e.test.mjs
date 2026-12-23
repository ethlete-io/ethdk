import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, startPageTreeOf, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitComponentFilesOf } from './split-components.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_ALONE_SIZE_SHOTS'];
const DEVICES = ['desktop', 'phone'];

/** `html` with the agent's component mark on the first element that starts with each tag of `marks`. */
const markedIn = (html, marks) =>
  Object.entries(marks).reduce((marked, [name, tag]) => {
    assert.ok(marked.includes(tag), `${tag} is on the page`);

    return marked.replace(tag, `${tag} data-component="${name}"`);
  }, html);

const projectOf = async (dir, { id, marks = {}, extraCss = '' }) => {
  const product = join(dir, 'project/.ethlete/design', id);
  const file = join(PAGES, id, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((extension) => readFile(`${file}.${extension}`, 'utf8')),
  );
  const { files } = splitComponentFilesOf({ html: markedIn(html, marks), css: `${css}\n${extraCss}`, source });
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

/** The size of the first shown place of each component in the frame `frameId`, null for one the frame does not show; `below` is the room under it, `ending` how much of it the paddings, borders and margins around it take. */
const sizesIn = (canvas, frameId, ids) =>
  canvas.locator(`[data-frame-id="${frameId}"][data-ready]`).evaluate(
    (frame, ids) =>
      Object.fromEntries(
        ids.map((id) => {
          const target = [...frame.querySelectorAll(`[studio-component-${id}]`)].find(
            (element) => element.getClientRects().length,
          );
          if (!target) return [id, null];
          const box = target.closest('[data-frame-box]');
          const outer = box.getBoundingClientRect();
          const own = target.getBoundingClientRect();
          const zoom = outer.width / box.offsetWidth;
          let ending = Number.parseFloat(getComputedStyle(target).marginBottom);
          for (
            let around = target.parentElement;
            !around.matches('[data-design-host]');
            around = around.parentElement
          ) {
            const { paddingBottom, borderBottomWidth, marginBottom } = getComputedStyle(around);
            ending += [paddingBottom, borderBottomWidth, marginBottom].reduce(
              (sum, value) => sum + parseFloat(value),
              0,
            );
          }

          return [
            id,
            {
              width: target.offsetWidth ?? own.width / zoom,
              height: target.offsetHeight ?? own.height / zoom,
              above: (own.top - outer.top) / zoom,
              below: (outer.bottom - own.bottom) / zoom,
              ending,
              frame: box.offsetHeight,
            },
          ];
        }),
      ),
    ids,
  );

const openStart = async (t, { dir, project, id }) => {
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: id }).first().click();
  // The canvas frame may be replaced while the product loads: ask the one that is there now.
  const canvas = await waitFor(async () => {
    const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    return (await frame.locator('[data-frame-id="page:phone"][data-ready]').isVisible()) && frame;
  }, 'the page on the canvas');
  const tree = await startPageTreeOf(page);
  const pick = async (component, devices) => {
    const file = join(project, '.ethlete/design', id, 'components', component, `${component}.json`);
    const { name } = JSON.parse(await readFile(file, 'utf8'));
    await waitFor(
      async () => {
        const titles = await tree
          .locator('.et-tree-node-label [title]')
          .evaluateAll((labels) => labels.map((label) => label.title));

        return titles.includes(name);
      },
      `the row of ${component}`,
      30_000,
    );
    await tree
      .locator('.et-tree-node-label')
      .filter({ has: page.getByTitle(name, { exact: true }) })
      .first()
      .click();
    await canvas
      .locator(`[data-frame-id="component-${component}:${devices.at(-1)}"][data-ready]`)
      .waitFor({ state: 'attached', timeout: 30_000 });
    const frames = await canvas
      .locator('[data-frame-box]')
      .evaluateAll((boxes) => boxes.map((box) => box.dataset.frameBox));
    assert.deepEqual(
      frames,
      devices.map((device) => `component-${component}:${device}`),
    );
  };

  return { page, canvas, pick };
};

const PRODUCTS = [
  {
    id: 'lagerleitstand',
    marks: { tabellenkopf: '<thead' },
    shown: [{ id: 'kennzahl' }, { id: 'tabellenkopf' }, { id: 'tbody' }, { id: 'nav' }],
  },
  {
    id: 'tischlerei',
    marks: { bildraster: '<div class="werkraster"' },
    shown: [{ id: 'werk' }, { id: 'angebot' }, { id: 'frage' }, { id: 'bildraster' }],
  },
  {
    id: 'tischlerei',
    name: 'tischlerei with heights from the page',
    marks: { bildraster: '<div class="werkraster"' },
    extraCss: `
.angebote { height: 700px; grid-template-rows: 1fr 60px 60px; }
.angebot { height: 100%; box-sizing: border-box; overflow: hidden; }
.werke { height: 400px; }
.werkraster { height: 40%; overflow: auto; }`,
    shown: [{ id: 'angebot' }, { id: 'bildraster' }],
  },
  {
    id: 'kaffee-shop',
    marks: { aufklapper: '<details open class="mehr"', kopfnavigation: '<nav class="flex gap-4 max-md:hidden"' },
    shown: [{ id: 'karte' }, { id: 'fuss' }, { id: 'aufklapper' }, { id: 'kopfnavigation', devices: ['desktop'] }],
  },
];

for (const { id, name = id, marks, extraCss, shown } of PRODUCTS) {
  test(
    `a component of the split ${name} page is alone as large as on its page, in a frame that ends with it`,
    {
      timeout: 600_000,
    },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-alone-size-'));
      const project = await projectOf(dir, { id, marks, extraCss });
      const { page, canvas, pick } = await openStart(t, { dir, project, id });
      const onPage = {};
      for (const device of DEVICES) {
        onPage[device] = await sizesIn(
          canvas,
          `page:${device}`,
          shown.map(({ id }) => id),
        );
      }
      const differing = [];
      for (const { id: component, devices = DEVICES } of shown) {
        await pick(component, devices);
        for (const device of devices) {
          const expected = onPage[device][component];
          const measure = async () =>
            (await sizesIn(canvas, `component-${component}:${device}`, [component]))[component];
          const fits = (alone) =>
            Math.abs(expected.width - alone.width) <= 1 &&
            Math.abs(expected.height - alone.height) <= 1 &&
            Math.abs(alone.below - alone.ending) <= 2;
          const alone = await waitFor(
            async () => {
              const size = await measure();

              return size && fits(size) ? size : null;
            },
            `${component} on ${device} alone`,
            3_000,
          ).catch(measure);
          if (process.env['STUDIO_V3_ALONE_SIZE_LOG'])
            console.log(JSON.stringify({ name, component, device, expected, alone }));
          if (!alone || !fits(alone)) differing.push({ component, device, expected, alone });
        }
        if (shotDir) await page.screenshot({ path: join(shotDir, `${name.replaceAll(' ', '-')}-${component}.png`) });
      }
      assert.deepEqual(differing, []);
    },
  );
}

test(
  'a component shown alone takes the height its page gives it once an image beside it arrives',
  { timeout: 600_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-alone-size-'));
    const project = await projectOf(dir, { id: 'kaffee-shop' });
    const { canvas, pick } = await openStart(t, { dir, project, id: 'kaffee-shop' });
    await pick('karte', DEVICES);
    const heightOf = async () => (await sizesIn(canvas, 'component-karte:desktop', ['karte'])).karte.height;
    await waitFor(async () => Math.abs((await heightOf()) - 404) <= 1, 'the height of the page', 5_000);
    await canvas.locator('[data-frame-id="component-karte:desktop"]').evaluate((frame) => {
      const image = frame.querySelectorAll('[studio-component-karte] img')[1];
      image.style.aspectRatio = 'auto';
      image.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="300"/>')}`;
    });
    await waitFor(async () => (await heightOf()) > 900, 'the height of the row with the tall image', 5_000);
  },
);
