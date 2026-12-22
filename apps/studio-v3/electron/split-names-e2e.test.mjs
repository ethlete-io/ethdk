import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { differentPixels } from './fixtures/split-canvas.mjs';
import { namesTurnOf } from './split-names-turn.mjs';
import { writeNames } from './split-names-write.mjs';
import { splitOf } from './split-start-page.mjs';
import { partKindsOf } from './studio-part-markup.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
const ANSWER_MS = 2_000;
/** Fewer pixels than a blank frame changes (320 000), more than the entrance animation of a page, which runs again. */
const BLANK_PIXELS = 40_000;
const CASES = {
  lagerleitstand: {
    names: {
      'components/kennzahl': 'Tageswert',
      'components/kennzahl.text': 'Bezeichnung',
      'elements/kennzahlen': 'Heute im Lager',
    },
    section: { id: 'kennzahlen', name: 'Kennzahlen', next: 'Heute im Lager' },
  },
  tischlerei: {
    names: {
      'components/frage': 'Häufige Frage',
      'components/frage.text': 'Frage',
      'elements/fragen': 'Gut zu wissen',
    },
    section: { id: 'fragen', name: 'Fragen', next: 'Gut zu wissen' },
  },
};

const productOf = async (dir, id) => {
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const read = (type) => readFile(join(product, `pages/start/layouts-round-1/seite.${type}`), 'utf8');
  const page = { html: await read('html'), css: await read('css'), source: await read('component.ts') };
  const split = splitOf(page, { kindOf: partKindsOf(product) });
  for (const [path, text] of Object.entries(split.files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
  await writeFile(join(product, 'start/adopted.json'), JSON.stringify({ startseite: 1 }));

  return { project, product, split };
};

/** An agent that answers with `names` two seconds after it was asked. */
const slowAgentOf =
  (names) =>
  ({ onEvent }) => {
    let timer = null;

    return {
      send: () => {
        timer = setTimeout(() => {
          onEvent({ type: 'text', id: 'm1', text: JSON.stringify({ names, same: [] }) });
          onEvent({ type: 'turn-end', error: null });
        }, ANSWER_MS);
      },
      stop: () => clearTimeout(timer),
    };
  };

/** Records what every painted frame of the canvas shows, one entry per change, until `stop`. */
const recorderOf = async (canvas) => {
  await canvas.evaluate(() => {
    const entries = [];
    const read = () =>
      [...document.querySelectorAll('[data-frame-box]')].map((box) => {
        const scroller = box.querySelector('[data-frame-scroll]');
        const rect = box.getBoundingClientRect();
        const host = box.querySelector('[data-design-host]');

        return {
          id: box.dataset.frameBox,
          at: [rect.x, rect.y, rect.width, rect.height].map(Math.round).join(' '),
          page: host ? Math.round(host.getBoundingClientRect().height) : null,
          scroll: scroller ? Math.round(scroller.scrollTop) : null,
          text: host?.innerText.trim().length ?? 0,
          look: [...(host?.querySelectorAll('*') ?? [])].reduce((sum, element) => {
            const style = getComputedStyle(element);
            const text = `${style.color}${style.backgroundColor}${style.fontSize}${style.padding}${style.display}`;

            return [...text].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, sum);
          }, 0),
          ready: !!box.querySelector('[data-ready]'),
          error: box.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
          pending: [...box.querySelectorAll('img')].filter((image) => !image.complete || !image.naturalWidth).length,
        };
      });
    const from = performance.now();
    const step = () => {
      const now = JSON.stringify(read());
      if (entries.at(-1)?.now !== now) entries.push({ ms: Math.round(performance.now() - from), now });
      window.__recording = requestAnimationFrame(step);
    };
    window.__entries = entries;
    step();
  });

  return {
    stop: () =>
      canvas.evaluate(() => {
        cancelAnimationFrame(window.__recording);

        return window.__entries.map(({ ms, now }) => ({ ms, frames: JSON.parse(now) }));
      }),
  };
};

/** Takes pictures of `clip` one after the other until `stop`; resolves with them. */
const picturesOf = (page, clip) => {
  let isRunning = true;
  const from = performance.now();
  const taking = (async () => {
    const pictures = [];
    while (isRunning) pictures.push({ ms: Math.round(performance.now() - from), png: await page.screenshot({ clip }) });

    return pictures;
  })();

  return {
    stop: () => {
      isRunning = false;

      return taking;
    },
  };
};

const selectedRowOf = (page) =>
  page
    .locator('et-tree [role="treeitem"][aria-selected="true"]')
    .evaluateAll((rows) => rows.map((row) => row.querySelector('.et-tree-node-label')?.textContent.trim()));

for (const [id, { names, section }] of Object.entries(CASES))
  for (const [kind, chosen] of Object.entries({ section }))
    test(
      `${id}: the names of a split land on the open page without a flicker, a chosen ${kind} stays chosen`,
      { timeout: 300_000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-split-names-'));
        const { project, product, split } = await productOf(dir, id);
        const { page } = await launchCanvasApp(t, { dir, project });
        const loads = [];
        page.on('framenavigated', (frame) => loads.push(frame.url()));
        t.after(() => rm(dir, { recursive: true, force: true }));
        await page.locator('et-select').first().click({ timeout: 90_000 });
        await page
          .locator('et-select-option')
          .filter({ hasText: /Produkt A/u })
          .first()
          .click();
        await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
        const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
        const canvas = await waitFor(
          async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
          'the canvas',
        );
        const readyIds = () =>
          canvas
            .locator('[data-frame-box]')
            .evaluateAll((boxes) =>
              boxes.filter((box) => box.querySelector('[data-ready]')).map((box) => box.dataset.frameBox),
            );
        await waitFor(async () => (await readyIds()).length >= 2, 'the split page paints');
        for (const node of ['Startseite', 'Bausteine']) {
          const row = tree.locator('[role="treeitem"]').filter({ hasText: node }).first();
          if ((await row.count()) && (await row.getAttribute('aria-expanded')) === 'false')
            await row.locator('et-tree-marker').first().click();
        }
        await tree
          .locator('.et-tree-node-label')
          .filter({ has: page.locator(`[title="${chosen.name}"]`) })
          .first()
          .click({ timeout: 30_000 });
        await page.waitForTimeout(2_500);
        await waitFor(async () => (await readyIds()).length >= 1, 'the chosen part paints');

        const clip = await page.locator('et-canvas').boundingBox();
        const rowBefore = await selectedRowOf(page);
        const recorder = await recorderOf(canvas);
        const pictures = picturesOf(page, clip);
        loads.length = 0;
        const { answer, finished } = await namesTurnOf(split, { spawn: slowAgentOf(names) }).done;
        const { state } = await writeNames(product, { split, answer, finished, round: 1 });
        assert.equal(state, 'named');
        await tree.locator(`[title="${chosen.next}"]`).first().waitFor({ timeout: 30_000 });
        await page.waitForTimeout(4_000);
        const shots = await pictures.stop();
        const entries = await recorder.stop();
        const rowAfter = await selectedRowOf(page);

        const images = shots.map(({ png }) => PNG.sync.read(png));
        const changes = shots.map(({ ms }, index) => ({
          ms,
          toFirst: differentPixels(images[0], images[index]),
          toLast: differentPixels(images.at(-1), images[index]),
        }));
        if (shotDir) {
          const name = `${id}-${kind}`;
          await mkdir(shotDir, { recursive: true });
          await writeFile(
            join(shotDir, `${name}.json`),
            JSON.stringify({ loads, rowBefore, rowAfter, entries, changes }, null, 1),
          );
          let last = null;
          for (const [index, { ms, png }] of shots.entries()) {
            if (last !== null && !differentPixels(images[last], images[index])) continue;
            last = index;
            await writeFile(join(shotDir, `${name}-${String(ms).padStart(5, '0')}.png`), png);
          }
        }
        assert.deepEqual(loads, [], 'the canvas keeps its document');
        assert.equal(entries.length, 1, 'every painted frame has the same place, scroll, text and styles');
        for (const frame of entries[0].frames) {
          assert.equal(frame.error, null);
          assert.ok(frame.ready && frame.page > 0 && frame.text > 0, 'the page is painted');
        }
        const unlike = Math.max(...changes.map(({ toLast }) => toLast));
        assert.ok(unlike <= BLANK_PIXELS, `a picture differs in ${unlike} px`);
        assert.deepEqual(rowBefore, [chosen.name]);
        assert.deepEqual(rowAfter, [chosen.next]);
      },
    );
