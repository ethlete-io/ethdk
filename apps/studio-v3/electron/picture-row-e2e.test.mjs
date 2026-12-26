import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { seenMoving, seenResting } from './fixtures/seen-video.mjs';
import { BOTH, element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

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
        html: `<h1>Beete</h1><et-carousel loop itemSize="full"><ng-template [etCarouselSlide]="slides" let-slide><h2>{{ slide }}</h2></ng-template></et-carousel>
          @for (one of [0, 1]; track one) {
            @if (one === 0) { ${media('gewaechshaus', 'Gewächshaus')} }
            @else { ${media('beet', 'Beet')} }
          }
          <div aria-hidden="true">${media('umriss', 'Umriss')}</div>`,
        css: ':host { display: block; padding: 24px; } studio-media { display: block; width: 320px; }',
        source: "export class Beete { protected readonly slides = ['Stauden', 'Kräuter']; }",
      }),
    },
    picture: { id: 'gewaechshaus', name: 'Gewächshaus', drawn: true },
    once: ['Stauden', 'Kräuter'],
    grouped: true,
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
        html: `<h1>Neue Stücke</h1><p>Eiche geölt</p>${media('hobelbank', 'Hobelbank').replace('<studio-media ', '<studio-media style="width: 200px" id="bank" ')}
          <studio-media kind="video" asset="ablauf" label="Ablauf" purpose="Film" aspect="4:3"></studio-media>`,
        css: ':host { display: block; padding: 24px; } studio-media { display: block; width: 320px; }',
      }),
    },
    picture: { id: 'hobelbank', name: 'Hobelbank', drawn: true, width: '200px' },
    video: { id: 'ablauf', name: 'Ablauf' },
    once: ['Neue Stücke', 'Ablauf'],
  },
];

for (const { name, files, picture, video, once, grouped } of PRODUCTS) {
  test(`${name}: a picture row leads to its picture, a new one is on the page`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, errors } = await openProduct(t, files);
    const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const rows = outline.locator('.et-tree-node-label');
    const row = rows.filter({ has: page.locator(`[title="${picture.name}"]`) });
    const section = outline.locator('.et-tree-node[aria-level="1"]').first();
    await waitFor(async () => (await section.getAttribute('aria-expanded')) !== null, 'what the section holds', 90_000);
    if ((await section.getAttribute('aria-expanded')) === 'false') {
      await section.locator('.et-tree-node-label').click();
      await page.keyboard.press('ArrowRight');
    }
    if (grouped) {
      const group = outline.getByRole('treeitem', { name: '2 Bilder', exact: true });
      await group.waitFor({ timeout: 60_000 });
      const toggle = group.locator('et-tree-marker');
      if ((await group.getAttribute('aria-expanded')) === 'true') await toggle.click();
      await row.waitFor({ state: 'hidden' });
      await shot('closed');
      await toggle.click();
      await row.waitFor();
      assert.equal(await outline.getByText('Umriss', { exact: true }).count(), 0);

      const next = 'Nächste Folie';
      await canvas().locator('[data-frame-box="page:desktop"]').getByRole('button', { name: next }).waitFor();
      await waitFor(
        async () => {
          const shown = await rows.allInnerTexts();
          if ([next, ...once].every((label) => shown.includes(label))) return true;
          const branch = outline.locator('.et-tree-node[aria-expanded="false"]').first();
          if (await branch.count()) await branch.locator('et-tree-marker').click();
          return false;
        },
        'the German labels and the original entries in the tree',
        30_000,
      );
    }
    await row.first().waitFor({ timeout: 60_000 });
    const folded = outline.locator('.et-tree-node[aria-level="2"][aria-expanded="false"]');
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

    const entryInView = () =>
      page.locator(`[data-image-entry="${picture.id}"]`).evaluate((entry) => {
        const { top, bottom } = entry.getBoundingClientRect();
        const board = entry.closest('et-part-board').getBoundingClientRect();
        return top >= board.top && bottom <= board.bottom;
      });
    await page.locator(`[data-image-entry="${picture.id}"]`).evaluate((entry) => {
      entry.style.marginBottom = '4000px';
      entry.closest('et-part-board').scrollTop = 2000;
    });
    assert.equal(await entryInView(), false, 'the entry is scrolled away');
    await row.click();
    await waitFor(entryInView, 'a second click on the picture row brings its entry back', 10_000);
    await page.locator(`[data-image-entry="${picture.id}"]`).evaluate((entry) => (entry.style.marginBottom = ''));

    const buffer = PNG.sync.write(new PNG({ width: 8, height: 6 }));
    await page
      .locator(`[data-image-file="${picture.id}"]`)
      .setInputFiles({ name: 'neu.png', mimeType: 'image/png', buffer });
    await page.locator(`[data-image-entry="${picture.id}"][data-image-state="real"]`).waitFor({ timeout: 30_000 });
    assert.deepEqual(await readFile(join(product, 'assets', 'images', `${picture.id}.png`)), buffer);

    await pageRowIn(page, 'Startseite').click();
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
    if (video) {
      const assets = join(product, 'assets');
      const videoRow = rows.filter({ has: page.locator(`[title="${video.name}"]`) });
      const swapTo = async (file) => {
        await videoRow.click();
        await page.locator(`[data-image-entry="${video.id}"][aria-current="true"]`).waitFor({ timeout: 10_000 });
        await page.locator(`[data-image-file="${video.id}"]`).setInputFiles(file);
        await page.locator(`[data-image-entry="${video.id}"][data-image-state="real"]`).waitFor({ timeout: 30_000 });
      };
      const drawnOn = (device, tag) =>
        canvas().locator(`[data-frame-box="page:${device}"] ${tag}[data-image="${video.id}"][data-image-state="real"]`);

      await swapTo(fileURLToPath(new URL('./fixtures/clip.mp4', import.meta.url)));
      await shot('video-board');
      await pageRowIn(page, 'Startseite').click();
      for (const device of BOTH) await drawnOn(device, 'video').waitFor({ timeout: 60_000 });
      for (const device of BOTH)
        await seenResting(drawnOn(device, 'video'), `the video in place of the placeholder, ${device},`);
      await shot('video-page');
      const studio = { page, canvas: canvas() };
      const screen = await openPrototype(studio);
      await seenMoving(screen.locator(`video[data-image="${video.id}"]`), 'the video in the prototype');
      await shot('video-prototype');
      await leavePrototype(studio);
      await waitFor(
        async () => (await readdir(join(assets, 'stills')).catch(() => [])).length === 4,
        'the four stills of the video',
        10_000,
      );

      await swapTo({ name: 'neu.png', mimeType: 'image/png', buffer });
      await waitFor(
        async () => (await readdir(join(assets, 'images'))).includes(`${video.id}.png`),
        'the picture in the place of the video',
        30_000,
      );
      await pageRowIn(page, 'Startseite').click();
      for (const device of BOTH) {
        await drawnOn(device, 'img').waitFor({ timeout: 60_000 });
        assert.equal(await drawnOn(device, 'video').count(), 0);
      }
      await shot('picture-page');
      await waitFor(
        async () => !(await readdir(join(assets, 'images'))).includes(`${video.id}.mp4`),
        'the replaced video is gone',
        10_000,
      );
      assert.deepEqual(await readdir(join(assets, 'stills')), []);
    }
    if (grouped) {
      const group = outline.getByRole('treeitem', { name: '2 Bilder', exact: true });
      const assertOpen = async (when) => {
        assert.equal(await group.getAttribute('aria-expanded'), 'true', `the picture row is open ${when}`);
        assert.equal(await row.isVisible(), true, `its picture is there ${when}`);
      };
      await assertOpen('after a new picture');

      const source = join(product, 'elements', 'beete', 'beete.html');
      const markup = await readFile(source, 'utf8');
      await writeFile(source, markup.replace('<h1>Beete</h1>', '<h1>Unsere Beete</h1>'));
      await waitFor(
        async () => (await rows.allInnerTexts()).includes('Unsere Beete'),
        'the redrawn page in the tree',
        60_000,
      );
      await page.waitForTimeout(1500);
      await shot('redrawn');
      await assertOpen('after a redraw');
    }
    assert.deepEqual(errors, []);
  });
}
