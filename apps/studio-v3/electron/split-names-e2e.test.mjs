import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { componentRowsIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { differentPixels } from './fixtures/split-canvas.mjs';
import { namesTurnOf } from './split-names-turn.mjs';
import { writeNames } from './split-names-write.mjs';
import { splitOf } from './split-start-page.mjs';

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
    component: { id: 'kennzahl', name: 'Baustein 4', next: 'Tageswert' },
  },
  tischlerei: {
    names: {
      'components/frage': 'Häufige Frage',
      'components/frage.text': 'Frage',
      'elements/fragen': 'Gut zu wissen',
    },
    section: { id: 'fragen', name: 'Fragen', next: 'Gut zu wissen' },
    component: { id: 'frage', name: 'Baustein 6', next: 'Häufige Frage' },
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

  return { project, product };
};

/** A round is ready for a pick only with a second variant. */
const addSecondVariant = async (product) => {
  const round = join(product, 'pages/start/layouts-round-1');
  for (const type of ['html', 'css', 'component.ts'])
    await cp(join(round, `seite.${type}`), join(round, `zweite.${type}`));
  const seite = JSON.parse(await readFile(join(round, 'seite.json'), 'utf8'));
  await writeFile(join(round, 'zweite.json'), JSON.stringify({ ...seite, name: 'Zweite', recommended: false }));
};

const splitIn = async (product) => {
  const read = (type) => readFile(join(product, `pages/start/layouts-round-1/seite.${type}`), 'utf8');
  const page = { html: await read('html'), css: await read('css'), source: await read('component.ts') };
  const split = splitOf(page);
  for (const [path, text] of Object.entries(split.files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
  await writeFile(join(product, 'start/adopted.json'), JSON.stringify({ startseite: 1 }));

  return split;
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
          error:
            box.querySelector('[data-design-error], [data-section-error], [data-alone-missing]')?.textContent ?? null,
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

/** What differs from one entry of `recorderOf` to the next, one line per field. */
const changesOf = (entries) =>
  entries.slice(1).flatMap(({ ms, frames }, index) => {
    const before = new Map(entries[index].frames.map((frame) => [frame.id, frame]));
    const after = new Map(frames.map((frame) => [frame.id, frame]));

    return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
      const [from, to] = [before.get(id), after.get(id)];
      if (!from || !to) return [`${ms} ms ${id}: ${to ? 'appears' : 'goes'}`];

      return Object.keys(to)
        .filter((field) => from[field] !== to[field])
        .map((field) => `${ms} ms ${id} ${field}: ${from[field]} -> ${to[field]}`);
    });
  });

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
    .evaluateAll((rows) => rows.map((row) => row.querySelector('.et-tree-node-label [title]')?.title));

const studioOf = async (t, { dir, project }) => {
  const { page } = await launchCanvasApp(t, { dir, project });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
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

  return { page, canvas, readyIds };
};

const choose = async ({ page, readyIds }, { id, name }, { frame, rowsIn }) => {
  await rowsIn(page, name).first().click({ timeout: 30_000 });
  await page.waitForTimeout(2_500);
  await waitFor(async () => (await readyIds()).some((ready) => ready.startsWith(frame)), `${id} paints`);
};

/** Runs `land`, which brings the names, and asserts that the row, the frames and the view of `chosen` stay. */
const assertStays = async ({ page, canvas }, { shot, chosen, land }) => {
  const loads = [];
  page.on('framenavigated', (frame) => loads.push(frame.url()));
  const clip = await page.locator('et-canvas').boundingBox();
  const rowBefore = await selectedRowOf(page);
  const recorder = await recorderOf(canvas);
  const pictures = picturesOf(page, clip);
  const from = performance.now();
  await land();
  const landedMs = Math.round(performance.now() - from);
  await page.locator(`nav[aria-label="Explorer"] [title="${chosen.next}"]`).first().waitFor({ timeout: 30_000 });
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
    await mkdir(shotDir, { recursive: true });
    await writeFile(
      join(shotDir, `${shot}.json`),
      JSON.stringify({ loads, rowBefore, rowAfter, entries, changes }, null, 1),
    );
    let last = null;
    for (const [index, { ms, png }] of shots.entries()) {
      if (last !== null && !differentPixels(images[last], images[index])) continue;
      last = index;
      await writeFile(join(shotDir, `${shot}-${String(ms).padStart(5, '0')}.png`), png);
    }
  }
  assert.deepEqual(rowBefore, [chosen.name]);
  assert.deepEqual(rowAfter, [chosen.next]);
  assert.deepEqual(loads, [], 'the canvas keeps its document');
  assert.equal(
    entries.length,
    1,
    `every painted frame has the same place, scroll, text and styles; land() was done at ${landedMs} ms:\n${changesOf(entries).join('\n')}`,
  );
  for (const frame of entries[0].frames) {
    assert.equal(frame.error, null);
    assert.ok(frame.ready && frame.page > 0 && frame.text > 0, 'the page is painted');
  }
  const unlike = Math.max(...changes.map(({ toLast }) => toLast));
  assert.ok(unlike <= BLANK_PIXELS, `a picture differs in ${unlike} px`);
};

/** Puts a `claude` first on the PATH that answers the names only after `answer()`, and every chat turn at once. */
const heldAgentOf = async (t, { dir, names }) => {
  const bin = join(dir, 'bin');
  const gate = join(dir, 'answer-names');
  await mkdir(bin);
  await writeFile(
    join(bin, 'claude'),
    `#!${process.execPath}
const { existsSync } = require('node:fs');
const reply = (text) => {
  const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
  line({ type: 'assistant', message: { id: 'msg-' + process.pid + '-' + Date.now(), content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const answerNames = () =>
  existsSync(${JSON.stringify(gate)}) ? reply(${JSON.stringify(JSON.stringify({ names, same: [] }))}) : setTimeout(answerNames, 50);
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean))
    line.includes('Give names to the building blocks') ? answerNames() : reply('Gut.');
});
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const { PATH } = process.env;
  process.env.PATH = [bin, PATH].join(delimiter);
  t.after(() => (process.env.PATH = PATH));

  return { answer: () => writeFile(gate, '') };
};

const LATE_MS = 3_000;
/** What reaches the canvas `LATE_MS` later than the rest of a new name: nothing or the name itself. */
const LATE = {
  '': async () => () => 0,
  ', also when the name comes late': async ({ page }) => {
    await page.evaluate((ms) => {
      const post = MessagePort.prototype.postMessage;
      window.__held = 0;
      MessagePort.prototype.postMessage = function (message, ...rest) {
        if (message?.kind !== 'content' && message?.kind !== 'view') return post.call(this, message, ...rest);
        window.__held += 1;
        setTimeout(() => post.call(this, message, ...rest), ms);
      };
    }, LATE_MS);

    return () => page.evaluate(() => window.__held);
  },
};

for (const [id, { names, section, component }] of Object.entries(CASES)) {
  test(
    `${id}: the names of a split land on the open page without a flicker, a chosen section stays chosen`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-split-names-'));
      const { project, product } = await productOf(dir, id);
      const split = await splitIn(product);
      // Studio asks for the missing names when it opens the product: without an answer it would write its own over the split.
      await heldAgentOf(t, { dir, names });
      const studio = await studioOf(t, { dir, project });
      t.after(() => rm(dir, { recursive: true, force: true }));
      await waitFor(async () => (await studio.readyIds()).length >= 2, 'the split page paints');
      await choose(studio, section, { frame: 'page:', rowsIn: sectionRowsIn });
      await assertStays(studio, {
        shot: `${id}-section`,
        chosen: section,
        land: async () => {
          const { answer, finished } = await namesTurnOf(split, { spawn: slowAgentOf(names) }).done;
          const { state } = await writeNames(product, { split, answer, finished, round: 1 });
          assert.equal(state, 'named');
        },
      });
    },
  );

  for (const [late, delayOn] of Object.entries(LATE))
    test(
      `${id}: a component chosen after the pick stays chosen, in the same view, when its better name lands${late}`,
      {
        timeout: 300_000,
      },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-split-names-'));
        const { project, product } = await productOf(dir, id);
        await addSecondVariant(product);
        const agent = await heldAgentOf(t, { dir, names });
        const studio = await studioOf(t, { dir, project });
        t.after(() => rm(dir, { recursive: true, force: true }));
        const { page, canvas } = studio;
        await waitFor(async () => (await studio.readyIds()).includes('r1:seite:desktop'), 'the round paints');
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1_000);
        const variant = await canvas.locator('[data-frame-box="r1:seite:desktop"]').boundingBox();
        await page.mouse.click(variant.x + variant.width / 2, variant.y + Math.min(variant.height / 2, 200));
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
        await waitFor(async () => (await studio.readyIds()).includes('page:desktop'), 'the picked page paints');
        await choose(studio, component, { frame: 'component-', rowsIn: componentRowsIn });
        const heldCount = await delayOn(studio);
        await assertStays(studio, {
          shot: `${id}-component${late.replace(/\W+/gu, '-')}`,
          chosen: component,
          land: agent.answer,
        });
        if (late) assert.ok((await heldCount()) > 0, 'something came late');
        const kept = await readFile(join(product, 'pages/start/page.html'), 'utf8');
        assert.ok(!kept.includes(`studio-component-${component.id}>`), 'the old id left the page');
      },
    );
}
