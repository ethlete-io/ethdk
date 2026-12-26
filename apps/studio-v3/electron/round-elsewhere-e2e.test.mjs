import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { chipSettled, CLUB, copyOf, openProduct, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const SECOND = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};
const PRODUCTS = [
  { name: 'shop', files: SHOP, id: 'regal', label: 'Regal', piece: 'sorte' },
  { name: 'club', files: CLUB, id: 'verein', label: 'Verein', piece: 'spiel' },
];

for (const { name, files, id, label, piece } of PRODUCTS) {
  test(`a round on another page has a line in the chat that opens it (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, { ...files, ...SECOND });
    const { page, canvas, product, shot } = app;
    const lines = page.locator('et-chat-panel [data-round-elsewhere]');
    const texts = async () => (await lines.allInnerTexts()).map((text) => text.trim()).sort();
    const linesAre = (wanted) =>
      waitFor(async () => JSON.stringify(await texts()) === JSON.stringify(wanted), `the lines ${wanted}`, 30_000);
    const isInView = async (frame) => {
      const area = await page.locator('et-canvas').boundingBox();
      const box = await canvas()
        .locator(`[data-frame-box="${frame}"]`)
        .first()
        .boundingBox({ timeout: 2_000 })
        .catch(() => null);

      return (
        !!box &&
        box.y < area.y + area.height &&
        box.y + box.height > area.y &&
        box.x < area.x + area.width &&
        box.x + box.width > area.x
      );
    };
    const dort = canvas().locator('[data-frame-box="page:desktop"] [data-section="dort"]');
    const goToSecond = async () => {
      await pageRowIn(page, 'Zweite').click();
      await dort.waitFor();
    };
    const marked = page.locator('et-tree[aria-label="Aufbau"] [aria-selected="true"] [title]');

    await goToSecond();
    await linesAre([]);
    await writeRound(product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    const ofSection = `„${label}“ auf „Startseite“: 2 Varianten`;
    await linesAre([ofSection]);
    await page.waitForTimeout(1_000);
    assert.equal(await dort.count(), 1, 'the canvas stays on the page the person looks at');
    await shot(`${name}-1-line`);

    await lines.first().click();
    const chip = `section:${id}:r1:b:desktop`;
    await waitFor(() => isInView(`section:${id}:r1:a:desktop`), 'the round is in view', 30_000);
    assert.equal(await marked.first().getAttribute('title'), label);
    await linesAre([]);
    await chipSettled(app, chip);
    await shot(`${name}-2-opened`);

    await goToSecond();
    await linesAre([ofSection]);
    const folder = join(product, `components/${piece}/${piece}-round-1`);
    await mkdir(folder, { recursive: true });
    for (const way of ['a', 'b']) {
      await writeFile(join(folder, `${way}.html`), `<h2>Weg ${way}</h2>`);
      await writeFile(join(folder, `${way}.css`), ':host { display: block; padding: 24px; }');
      await writeFile(join(folder, `${way}.component.ts`), files[`components/${piece}/${piece}.component.ts`]);
      await writeFile(join(folder, `${way}.json`), JSON.stringify({ name: way.toUpperCase(), why: 'Weil.' }));
    }
    await waitFor(async () => (await lines.count()) === 2, 'a line for each round', 30_000);
    await lines.filter({ hasNotText: label }).click();
    await waitFor(() => isInView(`component:${piece}:r1:a:desktop`), 'the round of the component is in view', 30_000);
    await shot(`${name}-3-component`);

    await goToSecond();
    await lines.filter({ hasText: label }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await goToSecond();
    await waitFor(async () => (await lines.filter({ hasText: label }).count()) === 0, 'the picked round has no line');
    assert.equal(await lines.count(), 1);
    assert.deepEqual(app.errors, []);
  });
}

for (const { name, files, id, label } of PRODUCTS) {
  test(`the line in the chat opens a round that new sections fold (${name})`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, product, shot } = await openProduct(t, { ...files, ...SECOND });
    const lines = page.locator('et-chat-panel [data-round-elsewhere]');
    const dort = canvas().locator('[data-frame-box="page:desktop"] [data-section="dort"]');
    await pageRowIn(page, 'Zweite').click();
    await dort.waitFor();
    const drawn = { html: '<h2>Neu</h2>', css: ':host { display: block; padding: 24px; }' };
    await writeRound(product, 'layouts-round-1', {
      a: { files: { html: '<main data-section="ganz" data-name="Ganz"><h1>Weg a</h1></main>', css: '' } },
      b: { files: { html: '<main data-section="ganz" data-name="Ganz"><h1>Weg b</h1></main>', css: '' } },
    });
    await writeRound(product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    await writeRound(product, 'new-sections-round-2', {
      a: { files: drawn, section: { id: 'neu-a', name: 'Neu a', after: id } },
    });
    await waitFor(async () => (await lines.count()) === 3, 'a line for each round', 30_000);
    const texts = await lines.allInnerTexts();
    const opensAt = async (text, frame) => {
      await lines.filter({ hasText: text }).first().click();
      await waitFor(
        async () => {
          const area = await page.locator('et-canvas').boundingBox();
          const box = await canvas().locator(`[data-frame-box="${frame}"]`).first().boundingBox({ timeout: 1_000 });

          return box.y < area.y + area.height && box.y + box.height > area.y;
        },
        `${frame} is in view, lines: ${texts}`,
        20_000,
      );
    };
    await opensAt(`„${label}“ auf`, `section:${id}:r1:a:desktop`);
    await shot(`${name}-4-section-folded`);
    await pageRowIn(page, 'Zweite').click();
    await dort.waitFor();
    await opensAt(/^\s*„Startseite“: 2 Varianten/u, 'r1:a:desktop');
    await shot(`${name}-5-page-folded`);
  });
}
