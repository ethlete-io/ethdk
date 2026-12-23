import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const media = (asset, label) =>
  `<studio-media kind="image" asset="${asset}" label="${label}" purpose="Foto" aspect="4:3"></studio-media>`;

const PRODUCTS = [
  {
    name: 'nursery',
    files: {
      'pages/start/page.html': '<main studio-element-beete data-section="beete" data-name="Beete"></main>',
      ...element('beete', {
        name: 'Beete',
        tag: 'main',
        html: `<h1>Beete</h1><et-carousel loop itemSize="full"><ng-template [etCarouselSlide]="slides" let-slide><h2>{{ slide }}</h2></ng-template></et-carousel>${media('gewaechshaus', 'Gewächshaus')}`,
        css: ':host { display: block; padding: 24px; } studio-media { display: block; width: 320px; }',
        source: "export class Beete { protected readonly slides = ['Stauden', 'Kräuter']; }",
      }),
    },
    picture: { id: 'gewaechshaus', name: 'Gewächshaus', drawn: true },
    once: ['Stauden', 'Kräuter'],
  },
  {
    name: 'meeting rooms',
    files: {
      'pages/start/page.html': '<section studio-element-raum data-section="raum" data-name="Raum"></section>',
      ...element('raum', {
        name: 'Raum',
        tag: 'section',
        html: `<h1>Raum 4</h1><p>Frei bis 15 Uhr</p><details><summary>Ausstattung</summary>${media('tafel', 'Tafel an der Wand')}</details>`,
        css: ':host { display: block; padding: 24px; } studio-media { display: block; width: 320px; }',
      }),
    },
    picture: { id: 'tafel', name: 'Tafel an der Wand', drawn: false },
    once: ['Raum 4'],
  },
  {
    name: 'joinery',
    files: {
      'pages/start/page.html':
        '<section studio-element-werkbank data-section="werkbank" data-name="Werkbank"></section>',
      ...element('werkbank', {
        name: 'Werkbank',
        tag: 'section',
        html: `<h1>Neue Stücke</h1><p>Eiche geölt</p>${media('hobelbank', 'Hobelbank').replace('<studio-media ', '<studio-media style="width: 200px" id="bank" ')}`,
        css: ':host { display: block; padding: 24px; } studio-media { display: block; width: 320px; }',
      }),
    },
    picture: { id: 'hobelbank', name: 'Hobelbank', drawn: true, width: '200px' },
    once: ['Neue Stücke'],
  },
];

for (const { name, files, picture, once } of PRODUCTS) {
  test(`${name}: a picture row leads to its picture, a new one is on the page`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, errors } = await openProduct(t, files);
    const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
    const outline = page.locator('et-tree').filter({ hasText: 'Startseite' }).filter({ hasText: 'Aufbau' });
    const rows = outline.locator('.et-tree-node-label');
    const row = rows.filter({ has: page.locator(`[title="${picture.name}"]`) });
    const section = outline.locator('.et-tree-node[aria-level="3"]').first();
    await waitFor(async () => (await section.getAttribute('aria-expanded')) !== null, 'what the section holds', 90_000);
    if ((await section.getAttribute('aria-expanded')) === 'false') {
      await section.locator('.et-tree-node-label').click();
      await page.keyboard.press('ArrowRight');
    }
    await row.first().waitFor({ timeout: 60_000 });
    const folded = outline.locator('.et-tree-node[aria-level="4"][aria-expanded="false"]');
    if (await folded.count()) {
      await folded.first().locator('.et-tree-node-label').click();
      await page.keyboard.press('ArrowRight');
    }
    await page.waitForTimeout(1500);
    await shot('tree');
    const labels = (await rows.allInnerTexts()).map(squeezed);
    for (const text of [...once, picture.name])
      assert.equal(labels.filter((label) => label === text).length, 1, `${text} in ${labels.join(', ')}`);
    assert.equal(await page.locator('[data-board-group="bilder"]').count(), 0);

    await row.click();
    await page.locator(`[data-image-entry="${picture.id}"][aria-current="true"]`).waitFor();
    assert.ok((await outline.locator('[aria-selected="true"]').allInnerTexts()).join().includes(picture.name));
    assert.ok(squeezed(await page.locator('[data-canvas-header]').innerText()).endsWith(`/ Bilder / ${picture.name}`));
    await shot('board');

    const buffer = PNG.sync.write(new PNG({ width: 8, height: 6 }));
    await page
      .locator(`[data-image-file="${picture.id}"]`)
      .setInputFiles({ name: 'neu.png', mimeType: 'image/png', buffer });
    await page.locator(`[data-image-entry="${picture.id}"][data-image-state="real"]`).waitFor({ timeout: 30_000 });
    assert.deepEqual(await readFile(join(product, 'assets', 'images', `${picture.id}.png`)), buffer);

    await rows
      .filter({ has: page.locator('[title="Startseite"]') })
      .first()
      .click();
    const shown = () => canvas().locator(`[data-image="${picture.id}"][data-image-state="real"]`);
    await waitFor(async () => (await shown().count()) > 0, 'the new picture on the page', 60_000);
    assert.equal(await shown().first().isVisible(), picture.drawn);
    if (picture.width)
      assert.equal(
        await shown()
          .first()
          .evaluate((image) => image.closest('studio-media').style.width),
        picture.width,
      );
    assert.deepEqual(errors, []);
  });
}
