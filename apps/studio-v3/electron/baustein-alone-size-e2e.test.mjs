import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, startPageTreeOf, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';
const shotDir = process.env['STUDIO_V3_ALONE_SIZE_SHOTS'];
const DEVICES = ['desktop', 'phone'];
const SIDES = ['left', 'above', 'right', 'below'];
const MARGIN = 24;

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
  const split = splitOf({ html: markedIn(html, marks), css: `${css}\n${extraCss}`, source });
  const { files, renamed } = finishedSplitOf(split, null);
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

  return { project: join(dir, 'project'), idOf: (component) => renamed[`components/${component}`] ?? component };
};

/** The size of the first shown place of each component in the frame `frameId`, null for one the frame does not show; `ownHeight` is its height without the one the page gives it, by a stretched row for example; `left`, `above`, `right` and `below` are the room between it and the edges of its frame. */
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
          const heightOf = () => target.offsetHeight ?? target.getBoundingClientRect().height / zoom;
          const height = heightOf();
          const style = target.getAttribute('style');
          target.style.setProperty('align-self', 'start', 'important');
          target.style.setProperty('height', 'auto', 'important');
          const ownHeight = heightOf();
          if (style === null) target.removeAttribute('style');
          else target.setAttribute('style', style);

          return [
            id,
            {
              width: target.offsetWidth ?? own.width / zoom,
              height,
              ownHeight,
              left: (own.left - outer.left) / zoom - box.clientLeft,
              above: (own.top - outer.top) / zoom - box.clientTop,
              right: (outer.right - own.right) / zoom - box.clientLeft,
              below: (outer.bottom - own.bottom) / zoom - box.clientTop,
            },
          ];
        }),
      ),
    ids,
  );

/** The room between the value table shown in the frame `frameId`, with its row names and the note above it, and the edges of its frame; null while rows that look the same are not joined yet. */
const tableRoomIn = (canvas, frameId, isJoined) =>
  canvas.locator(`[data-frame-id="${frameId}"][data-ready]`).evaluate((frame, isJoined) => {
    const drawing = frame.querySelector('[data-design-host] [data-studio-alone]');
    if (isJoined && !drawing.querySelector('[data-use-left]')) return null;
    const box = frame.closest('[data-frame-box]');
    const outer = box.getBoundingClientRect();
    const zoom = outer.width / box.offsetWidth;
    const cells = [...drawing.querySelectorAll('[data-use-table] > tr > :is(th, td)')]
      .filter((one) => one.checkVisibility())
      .map((one) => one.getBoundingClientRect());
    const edgeOf = (pick, edge) => pick(...cells.map((cell) => cell[edge]));
    const noteTop = drawing.hasAttribute('data-use-also')
      ? drawing.getBoundingClientRect().top + parseFloat(getComputedStyle(drawing).paddingTop) * zoom
      : Infinity;

    return {
      left: (edgeOf(Math.min, 'left') - outer.left) / zoom - box.clientLeft,
      above: (Math.min(noteTop, edgeOf(Math.min, 'top')) - outer.top) / zoom - box.clientTop,
      right: (outer.right - edgeOf(Math.max, 'right')) / zoom - box.clientLeft,
      below: (outer.bottom - edgeOf(Math.max, 'bottom')) / zoom - box.clientTop,
    };
  }, isJoined);

const openStart = async (t, { dir, project, id }) => {
  const { page, output } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page.locator('et-select-option').filter({ hasText: id }).first().click();
  // The canvas frame may be replaced while the product loads: ask the one that is there now.
  const canvas = await waitFor(async () => {
    const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));

    return (await frame.locator('[data-frame-id="page:phone"][data-ready]').isVisible()) && frame;
  }, 'the page on the canvas');
  // A frame is ready before its pictures and fonts are there, and both give the page its height.
  await waitFor(
    () =>
      canvas.evaluate(
        (devices) =>
          document.fonts.status === 'loaded' &&
          devices.every((device) => {
            const frame = document.querySelector(`[data-frame-id="page:${device}"][data-ready]`);

            return frame && [...frame.querySelectorAll('img')].every((image) => image.complete);
          }),
        DEVICES,
      ),
    'the pictures and fonts of the page',
  );
  await startPageTreeOf(page);
  const pick = async (component) => {
    const file = join(project, '.ethlete/design', id, 'components', component, `${component}.json`);
    const { name } = JSON.parse(await readFile(file, 'utf8'));
    const row = componentRowsIn(page, name).first();
    await waitFor(() => row.isVisible(), `the row of ${component}`, 30_000);
    await row.click();
    await canvas
      .locator(`[data-frame-id^="drawing-${component}-"][data-ready]`)
      .first()
      .waitFor({ state: 'attached', timeout: 30_000 });
    const frames = await canvas
      .locator('[data-frame-box]')
      .evaluateAll((boxes) => boxes.map((box) => box.dataset.frameBox));
    assert.deepEqual(
      frames.filter((id) => !id.startsWith(`drawing-${component}-`)),
      [],
    );

    return frames.find((id) => id.includes('-use-inputs-')) ?? frames[0];
  };

  return { page, canvas, pick, output };
};

const PRODUCTS = [
  {
    id: 'lagerleitstand',
    marks: { tabellenkopf: '<thead' },
    shown: [{ id: 'kennzahl' }, { id: 'tabellenkopf' }, { id: 'tbody', outside: { right: 49 } }, { id: 'nav' }],
  },
  {
    id: 'tischlerei',
    marks: { bildraster: '<div class="werkraster"' },
    shown: [{ id: 'werk' }, { id: 'angebot', isJoined: true }, { id: 'frage' }, { id: 'bildraster' }],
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
    shown: [{ id: 'angebot', isJoined: true }, { id: 'bildraster' }],
  },
  {
    id: 'lagerleitstand',
    name: 'lagerleitstand with a section pulled over the one before',
    extraCss: `
.kennzahlen { margin-top: -120px; }
.kennzahl { position: relative; }
.kennzahl span { position: absolute; top: -30px; left: 0; height: 20px; line-height: 20px; }`,
    shown: [{ id: 'kennzahl', isRowHigh: true, outside: { above: 30 } }],
  },
  {
    id: 'tischlerei',
    name: 'tischlerei with a section pulled over the one before',
    marks: { bildraster: '<div class="werkraster"' },
    extraCss: `
.werke { margin-top: -120px; padding-top: 0; }
.werk { box-shadow: -12px 0 32px 0 rgb(0 0 0 / 0.4); }
.werkraster { margin-top: -90px; }`,
    shown: [{ id: 'werk', shadow: { left: 44, above: 32, right: 20, below: 32 } }],
  },
  {
    id: 'kaffee-shop',
    marks: { aufklapper: '<details open class="mehr"', kopfnavigation: '<nav class="flex gap-4 max-md:hidden"' },
    shown: [{ id: 'karte', isRowHigh: true }, { id: 'fuss' }, { id: 'aufklapper' }, { id: 'kopfnavigation' }],
  },
];

for (const { id, name = id, marks, extraCss, shown } of PRODUCTS) {
  test(
    `a component of the split ${name} page is alone as wide as on its page and as high as it is itself or its row makes it, in a frame with an even margin around it`,
    {
      timeout: 600_000,
    },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-alone-size-'));
      const { project, idOf } = await projectOf(dir, { id, marks, extraCss });
      const { page, canvas, pick, output } = await openStart(t, { dir, project, id });
      const onPage = {};
      for (const device of DEVICES) {
        onPage[device] = await sizesIn(
          canvas,
          `page:${device}`,
          shown.map(({ id }) => idOf(id)),
        );
      }
      if (shotDir) await page.screenshot({ path: join(shotDir, `${name.replaceAll(' ', '-')}.png`) });
      const differing = [];
      for (const { id: called, isRowHigh = false, isJoined = false, outside = {}, shadow = {} } of shown) {
        const component = idOf(called);
        if (isJoined)
          await waitFor(() => output().includes(`sdk-alike {"part":"own:${component}"`), 'the compared table', 120_000);
        const frameId = await pick(component);
        {
          const device = 'desktop';
          const expected = onPage[device][component];
          const isTable = frameId.includes('-use-inputs-');
          const measure = async () => {
            const { [component]: size } = await sizesIn(canvas, frameId, [component]);

            if (!size || !isTable) return size;
            const room = await tableRoomIn(canvas, frameId, isJoined);

            return room && { ...size, ...room };
          };
          const roomOf = (side) =>
            isTable ? MARGIN + (outside[side] ?? 0) : Math.max(MARGIN + (outside[side] ?? 0), shadow[side] ?? 0);
          const fits = (alone) =>
            Math.abs(expected.width - alone.width) <= 1 &&
            Math.abs((isRowHigh ? expected.height : expected.ownHeight) - alone.height) <= 1 &&
            SIDES.every((side) => Math.abs(alone[side] - roomOf(side)) <= 2);
          const alone = await waitFor(
            async () => {
              const size = await measure();

              return size && fits(size) ? size : null;
            },
            `${component} on ${device} alone`,
            isJoined ? 15_000 : 3_000,
          ).catch(measure);
          if (process.env['STUDIO_V3_ALONE_SIZE_LOG'])
            console.log(JSON.stringify({ name, component: called, device, expected, alone }));
          if (!alone || !fits(alone)) differing.push({ component: called, device, expected, alone });
        }
        if (shotDir) await page.screenshot({ path: join(shotDir, `${name.replaceAll(' ', '-')}-${called}.png`) });
      }
      assert.deepEqual(differing, []);
    },
  );
}

test('a component shown alone grows with an image in it that arrives late', { timeout: 600_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-alone-size-'));
  const { project, idOf } = await projectOf(dir, { id: 'kaffee-shop' });
  const { canvas, pick } = await openStart(t, { dir, project, id: 'kaffee-shop' });
  const card = idOf('karte');
  const frameId = await pick(card);
  const sizeOf = async () => (await sizesIn(canvas, frameId, [card]))[card];
  assert.ok((await sizeOf()).height < 900);
  await canvas.locator(`[data-frame-id="${frameId}"]`).evaluate((frame, card) => {
    const image = [...frame.querySelectorAll(`[studio-component-${card}] img`)].find(
      (one) => one.getClientRects().length,
    );
    image.style.aspectRatio = 'auto';
    image.src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="300"/>')}`;
  }, card);
  await waitFor(
    async () => {
      const { height, below } = await sizeOf();

      return height > 900 && Math.abs(below - MARGIN) <= 2;
    },
    'the frame ends with the component and its tall image',
    5_000,
  );
});
