import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, markSectionIn, partVariantsRowIn } from './fixtures/explorer-rows.mjs';
import { askMove, movesOf, THERE } from './fixtures/section-moves.mjs';
import { PICKS, writeComponentPick, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, openProduct, STUDIO_CHROME_OFF } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { copyStoredFiles, storedFilesIn } from './fixtures/stored-files.mjs';
import { frameDiffOf } from './frame-diff.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { writeSources } from './product-state.mjs';

const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const OTHER_TYPE = JSON.parse(TYPE_ROUND).pairings.find(({ id }) => id === 'b').name;
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that moves the section of `one` when asked and answers every pick with one sentence. */
const agentOf = async (one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-undo-agent-'));
  const [bin, scriptPath] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(
    scriptPath,
    JSON.stringify([...movesOf(one, { round: 2 }), { when: 'bernommen', say: 'Gut.', files: {} }]),
  );
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: scriptPath,
    STUDIO_V3_RECORD: '',
  });

  return async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  };
};

const productOf = async (t, one) => {
  const [dir, sectionDir] = await Promise.all(
    ['component', 'section'].map((kind) => mkdtemp(join(tmpdir(), `studio-undo-${kind}-`))),
  );
  t.after(() => Promise.all([dir, sectionDir].map((path) => rm(path, { recursive: true, force: true }))));
  await writeComponentPick(dir, one);
  await writeSectionPick(sectionDir, one, { replaces: true });

  return {
    ...(await storedFilesIn(dir, { wanted: /^(?:elements|components|data)\/|^pages\/start\/page\.|^parts\.json$/u })),
    ...(await storedFilesIn(sectionDir, { wanted: /^pages\/start\/[^/]+-round-1\/(?!.*seite\.)/u })),
    'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
    'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
    'pages/zweite/content.css': '',
  };
};

/** What differs between two base64 pictures of a frame, or null. */
const diffOf = (one, other) => frameDiffOf(...[one, other].map((png) => PNG.sync.read(Buffer.from(png, 'base64'))));

/** Fails when two base64 pictures of a frame differ and prints both into the log, the only thing CI keeps of a red run. */
const assertSameLook = (before, after, message) => {
  const diff = diffOf(before, after);
  if (diff) {
    for (const [name, png] of Object.entries({ before, after })) console.log(`${name}: data:image/png;base64,${png}`);
  }
  assert.equal(diff, null, message);
};

/** Studio in its window on the product of `one`, its section chosen and the names of the opening written. */
const studioOf = async (t, one) => {
  const { name, section } = one;
  const files = await productOf(t, one);
  const clear = await agentOf(one);
  const app = await openProduct(t, files, { exactPixels: true }).finally(() => t.after(clear));
  const { page, product, canvas } = app;
  // Studio draws an opened component from a place it holds only in memory, so a fresh write in a copy lacks that drawing.
  const read = async (folder = product) => {
    const all = await storedFilesIn(folder, {
      wanted: /^(?:elements|components|data|pages|foundations|assets\/fonts)\/|^(?:parts|start\/adopted)\.json$/u,
      encoding: 'latin1',
    });
    const isOwnDrawing = (path) => {
      const id = path.split('/')[1];

      return isGeneratedDrawing(path) && !(`components/${id}/${id}.drawings.html` in all);
    };

    return Object.fromEntries(Object.entries(all).filter(([path]) => !isOwnDrawing(path)));
  };
  /** The files once Studio has written every page source that follows from them: the same as a fresh write in a copy gives. */
  const stand = () =>
    waitFor(
      async () => {
        const copy = await mkdtemp(join(tmpdir(), 'studio-undo-copy-'));
        try {
          const now = await read();
          const folder = join(copy, '.ethlete/design/produkt-a');
          await copyStoredFiles(dirname(product), dirname(folder));
          await writeSources(folder, { setsChange: true });

          return JSON.stringify(await read(folder)) === JSON.stringify(now) && now;
        } finally {
          await rm(copy, { recursive: true, force: true });
        }
      },
      'Studio wrote the page sources',
      60_000,
    );
  const namesWritten = (count, after) =>
    waitFor(
      async () => (app.output().match(/names of produkt-a after \d+ ms: \w+/gu) ?? []).length === count,
      `Studio wrote the names after ${after}`,
    );
  const labelOf = (path) => JSON.parse(files[path]).name;
  const row = (text) => page.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${text}"]`) });
  const { undo, redo, undoOnce } = stepButtonsOf(page);
  const pictureOf = async (frame) => {
    await page.mouse.move(700, 80);
    await canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
    let last = '';

    return waitFor(
      async () => {
        await page.waitForTimeout(500);
        const next = (await frame.screenshot({ animations: 'disabled' })).toString('base64');
        const isStill = next === last;
        last = next;

        return isStill && next;
      },
      'the frame stands still',
      30_000,
    );
  };
  const pageFrame = () => canvas().locator('[data-frame-box="page:desktop"]').first();
  /** The frame of a page is there before the page shows: until then a picture holds the view that is left. */
  const pageShows = async () => {
    await waitFor(
      () =>
        page.evaluate(() => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));

          return view.step() === 'startseite' && !view.isPreparing();
        }),
      'the page shows',
      30_000,
    );
    await pageFrame().waitFor();
  };
  /** The page alone: a foundation puts the variants of a section away, which would change the fitted scale. */
  const looks = async () => {
    await row('Schrift').first().click();
    await row('Startseite').first().click();
    await pageShows();
    await page.getByRole('button', { name: 'Einpassen' }).click();

    return pictureOf(pageFrame());
  };
  /** The drawing of the opened component `id` once the page and the drawing hold the text of the pick, or no longer do: both texts, and its picture at full size. */
  const drawingOf = async (id, isPicked) => {
    const textIn = async (frame) =>
      (await frame.locator(`[studio-component-${id}]`).first().innerText()).replace(/\s+/gu, ' ').trim();
    await row('Startseite').first().click();
    const shows = (frame, what) => waitFor(async () => /Neu$/u.test(await textIn(frame)) === isPicked, what, 30_000);
    await shows(pageFrame(), 'the page follows');
    const used = await textIn(pageFrame());
    await componentRowsIn(page, labelOf(`components/${id}/${id}.json`))
      .first()
      .click();
    const frame = canvas().locator(`[data-frame-box^="drawing-${id}-"]`).first();
    await shows(frame, 'the drawing follows');
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.viewMoved = true;
      view.scale.set(1);
      view.tx.set(40);
      view.ty.set(120);
    });

    return { used, picture: await pictureOf(frame), text: await textIn(frame) };
  };
  const take = async (chip) => {
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  const lastChange = () => page.locator('et-chat-panel div.self-center').last().innerText();
  const move = async () => {
    const order = () => readFile(join(product, 'pages/start/page.html'), 'utf8');
    const before = await order();
    await askMove(page, THERE);
    await waitFor(async () => (await order()) !== before, 'it moved');
  };

  await markSectionIn(page, labelOf(`elements/${section}/${section}.json`));
  await page
    .locator(`[data-chip^="section:${section}:"]`)
    .first()
    .waitFor()
    .catch(async (error) => {
      await app.shot(`undo-${name}-error`);
      const chips = await page.locator('[data-chip]').evaluateAll((all) => all.map((chip) => chip.dataset.chip));
      throw new Error(`${error.message} chips: ${chips.join(', ')}`);
    });
  await namesWritten(1, 'the opening');

  return {
    app,
    page,
    product,
    stand,
    namesWritten,
    labelOf,
    row,
    undo,
    redo,
    looks,
    drawingOf,
    take,
    undoOnce,
    lastChange,
    move,
  };
};

for (const one of PICKS) {
  const { name, section, piece } = one;
  test(
    `${name}: a section pick, its move and a component pick are undone, byte for byte and pixel for pixel`,
    { timeout: 240_000 },
    async (t) => {
      const { app, page, stand, namesWritten, labelOf, undo, looks, take, undoOnce, move } = await studioOf(t, one);
      const before = await stand();
      const chip = await page
        .locator(`[data-chip^="section:${section}:"][data-chip$=":desktop"]`)
        .evaluateAll((all) => all.map((each) => each.dataset.chip).find((id) => id.includes('fresh')));
      const seen = await looks();
      await partVariantsRowIn(page).click();
      await take(chip);
      await waitFor(() => undo.isEnabled(), 'the pick can be undone');
      await namesWritten(2, 'the section pick');
      const picked = await stand();
      await app.shot(`undo-${name}-1-button`);

      await move();
      const moved = await stand();
      assert.notDeepEqual(moved, picked);

      await componentRowsIn(page, labelOf(`components/${piece}/${piece}.json`))
        .first()
        .click();
      await take(`component:${piece}:r1:nested:desktop`);
      await namesWritten(3, 'the component pick');
      await waitFor(
        async () => /marke/u.test((await stand())[`components/${piece}/${piece}.html`]),
        'the piece is new',
      );
      await app.shot(`undo-${name}-1-three-changes`);

      await undoOnce();
      assert.deepEqual(await stand(), moved);
      await page.locator(`[data-chip="component:${piece}:r1:nested:desktop"]`).waitFor();
      await app.shot(`undo-${name}-2-after-one`);
      await undoOnce();
      assert.deepEqual(await stand(), picked);
      await undoOnce();
      assert.deepEqual(await stand(), before);
      assert.equal(await undo.isEnabled(), false, 'nothing is left to undo');
      await partVariantsRowIn(page).click();
      await page.locator(`[data-chip="${chip}"]`).waitFor();
      await app.shot(`undo-${name}-3-round-open`);
      assertSameLook(seen, await looks(), 'no pixel differs by more than 1 of 255');
      assert.equal(await page.locator('et-chat-panel').getByText('Zeichne jetzt nichts').count(), 0);
    },
  );

  test(
    `${name}: the drawing of an opened component is right after an undo and a redo`,
    { timeout: 240_000 },
    async (t) => {
      const { app, page, undo, redo, namesWritten, drawingOf, take, undoOnce } = await studioOf(t, one);
      const before = await drawingOf(piece, false);
      assert.equal(before.text, before.used);
      await take(`component:${piece}:r1:nested:desktop`);
      await waitFor(() => undo.isEnabled(), 'the pick can be undone');
      await namesWritten(2, 'the component pick');
      const picked = await drawingOf(piece, true);
      assert.equal(picked.text, picked.used);
      await app.shot(`undo-${name}-6-drawing-picked`);

      await undoOnce();
      await page.locator(`[data-chip="component:${piece}:r1:nested:desktop"]`).waitFor();
      const undone = await drawingOf(piece, false);
      assert.deepEqual([undone.text, undone.used], [before.text, before.used]);
      assertSameLook(before.picture, undone.picture, 'the drawing looks as before the pick');
      await app.shot(`undo-${name}-7-drawing-undone`);

      await redo.click();
      await waitFor(() => redo.isDisabled(), 'the redo is taken', 60_000);
      await waitFor(() => undo.isEnabled(), 'the pick is done again', 60_000);
      const redone = await drawingOf(piece, true);
      assert.deepEqual([redone.text, redone.used], [picked.text, picked.used]);
      assertSameLook(picked.picture, redone.picture, 'the drawing looks as after the pick');
      await app.shot(`undo-${name}-8-drawing-redone`);
    },
  );

  test(
    `${name}: a change of the type is undone, and the move before it can still be undone`,
    { timeout: 240_000 },
    async (t) => {
      const { app, page, product, stand, row, undo, looks, undoOnce, lastChange, move } = await studioOf(t, one);
      const before = await stand();
      await move();
      const moved = await stand();
      const seen = await looks();

      await writeFile(join(product, 'start/typography-round-2.json'), TYPE_ROUND);
      await row('Schrift').first().click();
      const chip = page.locator('[data-chip^="r2:b"] [role="button"]').first();
      await chip.waitFor();
      await page.waitForTimeout(1500);
      await chip.click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(async () => (await lastChange()).includes(OTHER_TYPE), 'the change of the type can be undone');
      assert.notDeepEqual(await stand(), moved);
      await waitFor(async () => diffOf(seen, await looks()) !== null, 'the page shows the other type', 60_000);
      await app.shot(`undo-${name}-4-type-changed`);

      await undoOnce();
      assert.deepEqual(await stand(), moved);
      assertSameLook(seen, await looks(), 'no pixel differs by more than 1 of 255');
      assert.ok(await undo.isEnabled(), 'the move can still be undone');
      await app.shot(`undo-${name}-5-type-undone`);
      await undoOnce();
      // The round the test wrote is a step of its own when Studio read it before the pick.
      if (await undo.isEnabled()) {
        assert.deepEqual(await stand(), moved);
        await undoOnce();
      }
      assert.deepEqual(await stand(), before);
      assert.equal(await undo.isEnabled(), false, 'nothing is left to undo');
    },
  );
}
