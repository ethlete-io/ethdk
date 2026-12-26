import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { chipSettled, CLUB, copyOf, openProduct, SHOP, writeRound } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const SECOND = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};
const PRODUCTS = [
  { name: 'shop', files: SHOP, id: 'regal', label: 'Regal', piece: 'sorte' },
  { name: 'club', files: CLUB, id: 'verein', label: 'Verein', piece: 'spiel' },
];

const colorOf = (way) => (way === 'a' ? 'rgb(250 215 120)' : 'rgb(190 225 200)');

for (const { name, files, id, label, piece } of PRODUCTS) {
  test(
    `a click on the row of a component or of new sections brings its variants into view (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { page, canvas, product, shot, errors } = app;
      const outline = page.locator('et-tree[aria-label="Aufbau"]');
      const row = (text) => outline.locator(`.et-tree-node-label:has([title="${text}"])`);
      const isInView = async (id) => {
        const area = await page.locator('et-canvas').boundingBox();
        const frame = canvas().locator(`[data-frame-box="${id}"]`).first();
        const box = await frame.boundingBox({ timeout: 2_000 }).catch(() => null);

        return (
          !!box &&
          box.y < area.y + area.height &&
          box.y + box.height > area.y &&
          box.x < area.x + area.width &&
          box.x + box.width > area.x
        );
      };
      const clickShows = async (text, id) => {
        await chipSettled(app, id);
        await page.evaluate(() => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.zoomBy(1);
          view.ty.update((ty) => ty - 20_000);
        });
        await waitFor(async () => !(await isInView(id)), `${id} is out of view`, 10_000);
        await page.waitForTimeout(1_500);
        assert.equal(await isInView(id), false, `${id} stays out of view until the click`);
        await row(text).first().click();
        await waitFor(() => isInView(id), `${id} is in view`, 30_000);
      };
      const section = (way) => ({ id: `neu-${way}`, name: `Neu ${way}`, after: id });
      const drawn = (way) => ({
        html: `<h2>Weg ${way}</h2>`,
        css: `:host { display: block; padding: 24px; background: ${colorOf(way)}; color: rgb(30 30 30); }`,
      });

      await writeRound(product, 'new-sections-round-1', {
        a: { files: drawn('a'), section: section('a') },
        b: { files: drawn('b'), section: section('b') },
      });
      await row('2 neue Abschnitte').waitFor({ timeout: 20_000 });
      await clickShows('2 neue Abschnitte', 'new:new-sections:r1:a:desktop');
      await shot(`${name}-4-new-sections`);

      const folder = join(product, `components/${piece}/${piece}-round-1`);
      await mkdir(folder, { recursive: true });
      for (const way of ['a', 'b']) {
        const { html, css } = drawn(way);
        await writeFile(join(folder, `${way}.html`), html);
        await writeFile(join(folder, `${way}.css`), css);
        await writeFile(join(folder, `${way}.component.ts`), files[`components/${piece}/${piece}.component.ts`]);
        await writeFile(join(folder, `${way}.json`), JSON.stringify({ name: way.toUpperCase(), why: 'Weil.' }));
      }
      await row('2 Varianten').first().waitFor({ timeout: 20_000 });
      await clickShows('2 Varianten', `component:${piece}:r1:a:desktop`);
      await shot(`${name}-5-component`);
      assert.deepEqual(errors, []);
    },
  );

  test(`open variants have a row in „Aufbau“ and a note in „Seiten“ (${name})`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, { ...files, ...SECOND });
    const { page, canvas, product, shot } = app;
    const button = (text) => page.getByRole('button', { name: text, exact: true });
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const variantRow = (text) => outline.locator(`.et-tree-node-label:has([title="${text}"])`);
    const noteIs = (title, wanted) =>
      waitFor(
        async () => (await pageRowIn(page, title).innerText()).includes('Varianten') === wanted,
        `the note on ${title} is ${wanted}`,
        20_000,
      );
    const isInView = async (selector) => {
      const area = await page.locator('et-canvas').boundingBox();
      const box = await canvas()
        .locator(selector)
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
    const comesInView = (selector) => waitFor(() => isInView(selector), `${selector} is in view`, 30_000);
    const first = `[data-frame-box="section:${id}:r1:a:desktop"]`;

    await pageRowIn(page, 'Zweite').click();
    await canvas().locator('[data-frame-box="page:desktop"] [data-section="dort"]').waitFor();
    await noteIs('Startseite', false);

    await writeRound(product, `${id}-round-1`, { a: copyOf(files, id), b: copyOf(files, id) });
    await noteIs('Startseite', true);
    await noteIs('Zweite', false);
    assert.equal(await variantRow('2 Varianten').count(), 0, 'the open page has none');
    await shot(`${name}-1-other-page`);

    await pageRowIn(page, 'Startseite').click();
    await variantRow('2 Varianten').waitFor({ timeout: 20_000 });
    const titles = await outline
      .locator('.et-tree-node-label [title]')
      .evaluateAll((all) => all.map(({ title }) => title));
    assert.equal(titles[titles.indexOf(label) + 1], '2 Varianten', 'the row stands directly under its part');
    await variantRow('2 Varianten').click();
    await comesInView(first);
    assert.equal(await outline.locator('[aria-selected="true"] [title]').first().getAttribute('title'), label);
    await chipSettled(app, `section:${id}:r1:b:desktop`);
    await shot(`${name}-2-clicked`);

    const area = await page.locator('et-canvas').boundingBox();
    await page.mouse.move(area.x + area.width / 2, area.y + 20);
    await page.evaluate(() => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.zoomBy(1);
      view.ty.update((ty) => ty - 20_000);
    });
    await waitFor(async () => !(await isInView(first)), 'the variants are out of view', 10_000);
    await variantRow('2 Varianten').click();
    await comesInView(first);

    await writeRound(product, `${id}-round-2`, { a: copyOf(files, id), b: copyOf(files, id), c: copyOf(files, id) });
    await variantRow('3 Varianten').waitFor({ timeout: 20_000 });
    assert.equal(await variantRow('2 Varianten').count(), 0, 'the new round replaces the row');
    await variantRow('3 Varianten').click();
    const chip = `section:${id}:r2:b:desktop`;
    await comesInView(`[data-frame-box="${chip}"]`);
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await button('Übernehmen').click();
    await variantRow('3 Varianten').waitFor({ state: 'detached', timeout: 30_000 });
    await noteIs('Startseite', false);

    await stepButtonsOf(page).undo.click();
    await variantRow('3 Varianten').waitFor({ timeout: 30_000 });
    await noteIs('Startseite', true);

    assert.deepEqual(app.errors, []);

    for (const number of [1, 2]) await rm(join(product, `pages/start/${id}-round-${number}`), { recursive: true });
    await variantRow('3 Varianten').waitFor({ state: 'detached', timeout: 30_000 });
    await noteIs('Startseite', false);

    const folder = join(product, 'pages/neue/layouts-round-1');
    await mkdir(folder, { recursive: true });
    for (const way of ['a', 'b']) {
      const html = `<section data-section="neu" data-name="Neu"><h1>Weg ${way}</h1></section>`;
      const about = { name: `Weg ${way}`, why: 'Weil.', recommended: way === 'a', page: { name: 'Neue' } };
      await writeFile(join(folder, `${way}.html`), html);
      await writeFile(join(folder, `${way}.css`), '');
      await writeFile(join(folder, `${way}.json`), JSON.stringify(about));
    }
    await pageRowIn(page, 'Neue').click({ timeout: 30_000 });
    await variantRow('2 Varianten').waitFor({ timeout: 20_000 });
    assert.equal(await outline.locator('.et-tree-node-label').count(), 1, 'a page nobody picked has only this row');
    await variantRow('2 Varianten').click();
    await page.waitForTimeout(2_000);
    await shot(`${name}-3-new-page`);
  });
}
