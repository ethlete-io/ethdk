import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { drawingFrameOf, waitFor } from './fixtures/canvas-app.mjs';
import { namedSplitOf } from './fixtures/named-split.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { splitOf } from './split-start-page.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const PRODUCTS = [
  { name: 'tischlerei', parts: { werke: 'werk', leistungen: 'angebot', fragen: 'frage' } },
  { name: 'lagerleitstand', parts: { werkzeuge: 'dichte', auftraege: 'tbody', kennzahlen: 'kennzahl' } },
];

const splitFixtureOf = async (name) => {
  const read = (ext) =>
    readFile(
      new URL(`./fixtures/split-pages/${name}/pages/start/layouts-round-1/seite.${ext}`, import.meta.url),
      'utf8',
    );
  const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(read));

  return namedSplitOf(splitOf({ html, css, source }));
};

for (const { name, parts: called } of PRODUCTS) {
  test(`${name}: „Aufbau“ opens the way to the mark and keeps what a hand did`, { timeout: 300_000 }, async (t) => {
    const { files, renamed } = await splitFixtureOf(name);
    const parts = Object.fromEntries(
      Object.entries(called).map(([section, id]) => [section, renamed[`components/${id}`] ?? id]),
    );
    const { page, canvas } = await openProduct(t, files);
    const nameOf = (path) => JSON.parse(files[path]).name;
    const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `open-rows-${name}-${at}.png`) });
    const sectionOf = (id) => nameOf(`elements/${id}/${id}.json`);
    const componentOf = (id) => nameOf(`components/${parts[id]}/${parts[id]}.json`);
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const openNow = async () =>
      (await outline.locator('.et-tree-node[aria-level="1"][aria-expanded="true"] .et-tree-node-label').allInnerTexts())
        .map((text) => text.trim())
        .sort();
    const opens = async (ids, what) => {
      const expected = ids.map(sectionOf).sort();
      await waitFor(async () => JSON.stringify(await openNow()) === JSON.stringify(expected), what, 20_000).catch(
        async (error) => {
          throw new Error(`${error.message}: ${JSON.stringify(await openNow())}`);
        },
      );
      await page.waitForTimeout(400);
      assert.deepEqual(await openNow(), expected, `${what} and stays so`);
    };
    const clickPart = async (id, device = 'desktop') => {
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(800);
      const box = await canvas()
        .locator(`[data-frame-box="page:${device}"] [data-section="${id}"] [studio-component-${parts[id]}]`)
        .first()
        .boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const marks = (label) =>
      waitFor(
        async () =>
          (await outline.locator(`[aria-selected="true"] .et-tree-node-label [title="${label}"]`).count()) === 1,
        `${label} is marked`,
        20_000,
      );
    const mark = async (id, device) => {
      await clickPart(id, device);
      await marks(sectionOf(id));
      await clickPart(id, device);
      const context = `Im Kontext: Startseite › ${sectionOf(id)} › ${componentOf(id)}`;
      await waitFor(
        async () => {
          const shown = await page.getByText(/^Im Kontext:/u).innerText();

          return shown === context || shown.startsWith(`${context} › `);
        },
        `${context} is marked`,
        20_000,
      ).catch(async (error) => {
        throw new Error(`${error.message}: ${await page.getByText(/^Im Kontext:/u).innerText()}`);
      });
    };
    const toggle = (id) =>
      outline
        .locator(`.et-tree-node[aria-level="1"]:has(.et-tree-node-label [title="${sectionOf(id)}"])`)
        .first()
        .locator('.et-tree-node-chevron')
        .first()
        .click();
    const [first, second, third] = Object.keys(parts);

    await waitFor(
      async () => (await outline.locator('.et-tree-node[aria-level="1"][aria-expanded="false"]').count()) >= 3,
      'the sections hold something',
      60_000,
    );
    await opens([], 'the start shows only the sections');
    await shot('start');

    for (const id of [first, second, third]) {
      await mark(id);
      await opens([id], `only the way to ${id} is open`);
    }
    await shot('marked');

    await toggle(first);
    await opens([first, third], 'a click on a marker opens its row and leaves the mark with its way');
    await mark(second);
    await opens([first, second], 'the row a hand opened stays');
    await toggle(second);
    await opens([first], 'a hand closes the way to the mark');
    await clickPart(third);
    await marks(sectionOf(third));
    await opens([first], 'the closed row stays closed');
    await mark(second);
    await opens([first, second], 'a mark that needs it opens it');
    await shot('hand');

    await page.getByRole('radio', { name: 'Mobil', exact: true }).click();
    await opens([first, second], 'Mobil keeps the way and the hand');
    await mark(third, 'phone');
    await opens([first, third], 'a mark on the phone opens its way');
    assert.equal(await page.getByRole('radio', { name: 'Mobil', exact: true }).getAttribute('aria-checked'), 'true');
    await shot('mobil');

    await outline
      .locator(`.et-tree-node-label [title="${componentOf(third)}"]`)
      .first()
      .click();
    await canvas()
      .locator(`[data-frame-id="${drawingFrameOf(parts[third])}"]`)
      .waitFor({ timeout: 30_000 });
    await shot('alone');
    await page.keyboard.press('Escape');
    await opens([first], 'the page keeps the row a hand opened while a component stood alone');
  });
}
