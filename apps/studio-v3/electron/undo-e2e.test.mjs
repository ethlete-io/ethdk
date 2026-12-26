import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeComponentPick, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, openProduct, STUDIO_CHROME_OFF } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { frameDiffOf } from './frame-diff.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { writeSources } from './product-state.mjs';

const TYPE_ROUND = await readFile(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const OTHER_TYPE = JSON.parse(TYPE_ROUND).pairings.find(({ id }) => id === 'b').name;
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const readAll = async (dir, wanted, encoding = 'utf8') =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(dir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
        .filter((path) => wanted.test(path))
        .sort()
        .map(async (path) => [path, await readFile(join(dir, path), encoding)]),
    ),
  );

/** A `claude` that answers every turn with one sentence. */
const agentOf = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-undo-agent-'));
  const [bin, scriptPath] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(scriptPath, JSON.stringify([{ when: 'bernommen', say: 'Gut.', files: {} }]));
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
    ...(await readAll(dir, /^(?:elements|components|data)\/|^pages\/start\/page\.|^parts\.json$/u)),
    ...(await readAll(sectionDir, /^pages\/start\/[^/]+-round-1\/(?!.*seite\.)/u)),
    'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
    'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
    'pages/zweite/content.css': '',
  };
};

/** What differs between two base64 pictures of a frame, or null. */
const diffOf = (one, other) => frameDiffOf(...[one, other].map((png) => PNG.sync.read(Buffer.from(png, 'base64'))));

/** Studio in its window on the product of `one`, its section chosen and the names of the opening written. */
const studioOf = async (t, one) => {
  const { name, section } = one;
  const files = await productOf(t, one);
  const clear = await agentOf();
  const app = await openProduct(t, files, { exactPixels: true }).finally(() => t.after(clear));
  const { page, product, canvas } = app;
  // Studio draws an opened component from a place it holds only in memory, so a fresh write in a copy lacks that drawing.
  const read = async (folder = product) => {
    const all = await readAll(
      folder,
      /^(?:elements|components|data|pages|foundations|assets\/fonts)\/|^(?:parts|start\/adopted)\.json$/u,
      'latin1',
    );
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
          await cp(dirname(product), dirname(folder), { recursive: true });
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
  const { undo, undoOnce } = stepButtonsOf(page);
  const looks = async () => {
    await row('Startseite').first().click();
    await canvas().locator('[data-frame-box="page:desktop"]').first().waitFor();
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.mouse.move(700, 80);
    await canvas().addStyleTag({ content: STUDIO_CHROME_OFF });
    const frame = canvas().locator('[data-frame-box="page:desktop"]').first();
    let last = '';

    return waitFor(
      async () => {
        await page.waitForTimeout(500);
        const next = (await frame.screenshot({ animations: 'disabled' })).toString('base64');
        const isStill = next === last;
        last = next;

        return isStill && next;
      },
      'the page stands still',
      30_000,
    );
  };
  const take = async (chip) => {
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };

  const lastChange = () => page.locator('et-chat-panel div.self-center').last().innerText();
  const move = async () => {
    const down = page.getByRole('button', { name: /nach unten/iu });
    const up = page.getByRole('button', { name: /nach oben/iu });
    const label = labelOf(`elements/${section}/${section}.json`);
    await sectionRowsIn(page, label).first().click();
    await ((await down.isEnabled()) ? down : up).click();
    // The chat the fixture brings along ends with a move of another section.
    await waitFor(
      async () => /verschoben\.$/u.test(await lastChange()) && (await lastChange()).includes(`„${label}“`),
      'it moved',
    );
  };

  await sectionRowsIn(page, labelOf(`elements/${section}/${section}.json`))
    .first()
    .click();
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
    looks,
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
      await sectionRowsIn(page, labelOf(`elements/${section}/${section}.json`))
        .first()
        .click();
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
      await sectionRowsIn(page, labelOf(`elements/${section}/${section}.json`))
        .first()
        .click();
      await page.locator(`[data-chip="${chip}"]`).waitFor();
      await app.shot(`undo-${name}-3-round-open`);
      assert.equal(diffOf(seen, await looks()), null, 'no pixel differs by more than 1 of 255');
      assert.equal(await page.locator('et-chat-panel').getByText('Zeichne jetzt nichts').count(), 0);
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
      assert.equal(diffOf(seen, await looks()), null, 'no pixel differs by more than 1 of 255');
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
