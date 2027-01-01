import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { productOf } from './fixtures/further-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { element } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_V3_LABEL_SHOT_DIR'];
const ASPECTS = {
  gross: [21, 9],
  dunkel: [4, 3],
  hell: [3, 2],
  klein: [1, 1],
  schmal: [1, 1],
  tausch: [1, 1],
  eng: [3, 2],
  rand: [3, 2],
  winzig: [3, 2],
};
const LABELLED = ['gross', 'dunkel', 'hell', 'schmal', 'tausch', 'eng', 'rand', 'video'];
const TOO_SMALL = ['klein', 'winzig'];

const contentOf = ({ subject, title }) => {
  const media = (asset, label, more = '') =>
    `<studio-media kind="image" asset="${asset}" aspect="${ASPECTS[asset].join(':')}" purpose="Bild" label="${label}"${more}></studio-media>`;

  return {
    html: `<div class="eng">${media('eng', subject, ' fit="contain"')}</div>
<div class="rand">${media('rand', subject)}</div>
<div class="winzig">${media('winzig', subject, ' fit="contain"')}</div>
<div class="kopfbild">${media('gross', subject)}<h1>${title}</h1></div>
<div class="dunkel">${media('dunkel', `${subject} am Abend`)}</div>
<div class="hell">${media('hell', `${subject} am Tag`)}${media('tausch', `${subject} im Detail`)}</div>
<div class="kleine">${media('klein', subject, ' class="klein"')}${media('schmal', `${subject} mit einem sehr langen Namen`, ' class="schmal"')}</div>
<studio-media kind="video" asset="film" label="Film: ${subject}"></studio-media>`,
    css: '.eng studio-media { aspect-ratio: auto; width: 100%; height: 90px; } .winzig studio-media { aspect-ratio: auto; height: 20px; } .rand studio-media { box-sizing: border-box; padding-inline: 80px; } .kopfbild { position: relative; } .kopfbild h1 { position: absolute; left: 24px; bottom: 24px; margin: 0; color: white; font-size: 32px; } .dunkel { background: black; padding: 24px; } .hell { background: white; padding: 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 16px; } .kleine { display: flex; align-items: flex-start; gap: 16px; padding: 24px; } .klein { width: 32px; } .schmal { width: 96px; }',
  };
};

const filesUnder = async (dir) => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });

  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
};

const measure = (frameId) => {
  const frame = document.querySelector(`[data-frame-id="${frameId}"]`);
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  const paintedBoxOf = (element) => {
    const box = element.getBoundingClientRect();
    if (getComputedStyle(element).objectFit !== 'contain' || !element.naturalWidth) return box;
    const scale = Math.min(box.width / element.naturalWidth, box.height / element.naturalHeight);
    const width = element.naturalWidth * scale;
    const height = element.naturalHeight * scale;
    const left = box.left + (box.width - width) / 2;
    const top = box.top + (box.height - height) / 2;

    return { left, top, right: left + width, bottom: top + height };
  };

  return [...frame.querySelectorAll('studio-media')].map((media) => {
    const image = media.querySelector('img');
    const tag = media.querySelector('[data-placeholder-label]');
    const source = image?.getAttribute('src') ?? getComputedStyle(media).backgroundImage.replace(/^url\("|"\)$/gu, '');
    const svg = source.startsWith('data:') ? decodeURIComponent(source.split(',')[1]) : '';
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = /fill="([^"]+)"/u.exec(svg)?.[1] ?? 'transparent';
    paint.fillRect(0, 0, 1, 1);
    const box = paintedBoxOf(image ?? media);
    const shown = tag && getComputedStyle(tag).display !== 'none' ? tag.getBoundingClientRect() : null;

    return {
      asset: image?.getAttribute('data-image') ?? 'video',
      real: image?.getAttribute('data-image-state') === 'real',
      svg,
      rgb: [...paint.getImageData(0, 0, 1, 1).data],
      width: box.right - box.left,
      height: box.bottom - box.top,
      tags: media.querySelectorAll('[data-placeholder-label]').length,
      label: tag?.textContent.trim() ?? '',
      cut: Boolean(tag) && tag.scrollWidth > tag.clientWidth,
      fontPx: tag ? Number.parseFloat(getComputedStyle(tag).fontSize) : 0,
      inside:
        !shown ||
        (shown.left >= box.left - 0.5 &&
          shown.top >= box.top - 0.5 &&
          shown.right <= box.right + 0.5 &&
          shown.bottom <= box.bottom + 0.5),
      shown: Boolean(shown),
      covering: shown
        ? [...frame.querySelectorAll('h1, h2, p')]
            .filter((text) => overlap(shown, text.getBoundingClientRect()))
            .map((text) => text.textContent.trim())
        : [],
    };
  });
};

const openOn = async (t, product, write) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-placeholder-'));
  const made = await productOf(dir, { id: product.id, pages: [] });
  await write(made.product);
  const { page } = await launchCanvasApp(t, { dir, project: made.project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));

  return { page, product: made.product, canvas };
};

const expectPlaceholders = async (canvas, frameIds, product, swapped = []) => {
  for (const frameId of frameIds) {
    const pictures = await waitFor(async () => {
      const found = await canvas().evaluate(measure, frameId);
      const ready = found.length === 10 && found.every((one) => swapped.includes(one.asset) === one.real);

      return ready && found.filter((one) => one.shown).length >= LABELLED.length - swapped.length && found;
    }, `${frameId} draws its pictures`);
    for (const one of pictures) {
      const what = `${product.id} ${frameId} ${one.asset}`;
      if (swapped.includes(one.asset)) {
        assert.equal(one.tags, 0, `${what}: a real file has no label`);
        continue;
      }
      assert.deepEqual(one.rgb.slice(0, 3), Array(3).fill(one.rgb[0]), `${what}: grey`);
      assert.ok(one.rgb[0] > 80 && one.rgb[0] < 180, `${what}: stands on light and dark, ${one.rgb[0]}`);
      assert.equal(one.rgb[3], 255, `${what}: opaque`);
      assert.doesNotMatch(one.svg, /<text|Gradient/u, `${what}: neither baked text nor gradient`);
      const [across, down] = ASPECTS[one.asset] ?? [16, 9];
      const isStretched = one.asset === 'rand';
      assert.ok(
        isStretched || Math.abs(one.width / one.height / (across / down) - 1) < 0.05,
        `${what}: ${one.width}x${one.height}`,
      );
      assert.ok(one.inside, `${what}: label inside its picture`);
      if (TOO_SMALL.includes(one.asset)) {
        assert.equal(one.shown, false, `${what}: too small for a label`);
        continue;
      }
      assert.ok(one.label.includes(product.subject), `${what}: says what belongs there, "${one.label}"`);
      assert.ok(one.fontPx >= 11 && one.fontPx <= 16, `${what}: ${one.fontPx}px`);
      assert.deepEqual(one.covering, [], `${what}: clear of other text`);
      if (one.asset === 'schmal') assert.ok(one.cut, `${what}: a long label is cut`);
    }
  }
};

const shoot = async (page, name) => {
  if (!shotDir) return;
  await mkdir(shotDir, { recursive: true });
  await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: join(shotDir, `${name}.png`) });
};

const product = { id: 'lagerleitstand', subject: 'Foto der Laderampe', title: 'Wer heute arbeitet' };

test('a round names each missing picture on a neutral area', { timeout: 240_000 }, async (t) => {
  const { page, canvas } = await openOn(t, product, async (folder) => {
    const round = 'pages/start/layouts-round-1';
    const { html, css } = contentOf(product);
    for (const name of ['seite', 'zweite'])
      await writeFiles(folder, {
        [`${round}/${name}.html`]: `<main><section data-section="flaeche" data-name="Fläche">${html}</section></main>`,
        [`${round}/${name}.css`]: css,
        [`${round}/${name}.component.ts`]: 'export class Inhalt {}',
      });
  });
  await expectPlaceholders(canvas, ['r1:seite:desktop', 'r1:seite:phone'], product);
  await shoot(page, `${product.id}-round`);
});

test('a split page names each missing picture until a real file is there', { timeout: 240_000 }, async (t) => {
  const content = contentOf(product);
  const opened = await openOn(t, product, async (folder) => {
    await rm(join(folder, 'pages/start'), { recursive: true });
    await writeFiles(folder, {
      'pages/start/page.json': '{ "free": true, "split": true }',
      'pages/start/page.html': '<main studio-element-flaeche data-section="flaeche" data-name="Fläche"></main>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('flaeche', {
        name: 'Fläche',
        tag: 'main',
        ...content,
        css: `:host { display: block; } ${content.css}`,
      }),
    });
  });
  const { page, canvas } = opened;
  const frames = ['page:desktop', 'page:phone'];
  await expectPlaceholders(canvas, frames, product);
  await shoot(page, `${product.id}-split`);

  const written = await Promise.all((await filesUnder(opened.product)).map((file) => readFile(file, 'latin1')));
  assert.ok(
    !written.some((text) => /data-placeholder-label|studio-media-label|data:image\/svg/u.test(text)),
    'neither label nor placeholder reaches the product files',
  );

  const real = new PNG({ width: 40, height: 40 });
  real.data.fill(255);
  await writeFiles(opened.product, {
    'assets/images.json': '{ "images": { "tausch": { "file": "images/tausch.png" } } }',
  });
  await mkdir(join(opened.product, 'assets/images'), { recursive: true });
  await writeFile(join(opened.product, 'assets/images/tausch.png'), PNG.sync.write(real));
  await expectPlaceholders(canvas, frames, product, ['tausch']);
});
