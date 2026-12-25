import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { FONTS } from '../src/app/fonts.ts';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const COLOR_KEYS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const lookOf = ({ hexes, ...look }) => ({
  ...look,
  why: 'Passt zur Aufgabe.',
  recommended: false,
  colors: Object.fromEntries(COLOR_KEYS.map((key, at) => [key, `#${hexes.split(' ')[at]}`])),
});
const KERBE = lookOf({
  id: 'kerbe',
  name: 'Kerbe',
  hexes: '7a4a21 2f5d50 faf6ef ede2d1 d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d',
  heading: { font: 'Fraunces', fallback: 'serif', weight: 600 },
  body: { font: 'Fraunces', fallback: 'serif', weight: 400 },
});
const SIGNAL = lookOf({
  id: 'signal',
  name: 'Signal',
  hexes: '38d6c4 ffb020 0b0f14 1f2b38 3a4a5c eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c',
  heading: { font: 'Jost', fallback: 'sans-serif', weight: 800 },
  body: { font: 'Inter', fallback: 'sans-serif', weight: 400 },
});
const PRODUCTS = [
  { id: 'tischlerei', looks: [KERBE, SIGNAL] },
  { id: 'leitstand', looks: [SIGNAL, KERBE], isSdk: true },
  { id: 'tischlerei-sdk', looks: [KERBE, SIGNAL], isSdk: true },
];
const SPACING = { base: 4, steps: [1, 2, 3, 4, 6, 9, 12], radius: { sm: 6, md: 11, lg: 21 } };

const directionOf = ({ id, name, why, colors, heading, body }) => ({
  id,
  name,
  why,
  colors: { primary: colors.primary, background: colors.background, text: colors.text },
  fonts: { heading: heading.font, body: body.font },
  radius: 11,
  sample: { brand: name },
});

const filesOf = ({ id, looks, isSdk }) => {
  const [{ colors, heading, body, ...head }] = looks;
  const direction = directionOf(looks[0]);

  return {
    'product.json': JSON.stringify({ name: id }),
    'start/direction.json': JSON.stringify({ round: 1, ...direction }),
    'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }),
    'start/round-2.json': JSON.stringify({
      note: 'Zwei Vorschläge',
      replies: ['Ruhiger'],
      directions: looks.map((look, at) => ({
        id: look.id,
        name: look.name,
        why: look.why,
        recommended: at === 0,
        sample: { brand: look.name },
        foundations: {
          colors: look.colors,
          typography: { heading: look.heading, body: look.body },
          spacing: SPACING,
          icons: { set: 'lucide' },
        },
      })),
    }),
    'foundations/colors/colors.json': JSON.stringify({ round: 0, ...head, colors: isSdk ? {} : colors }),
    'foundations/typography/typography.json': JSON.stringify({ round: 0, ...head, heading, body }),
    ...(isSdk && { [THEMES_FILE]: themesTextOf(productThemesOf(direction, colors)) }),
  };
};

const studioOf = async (t, product) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-foundation-readable-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const design = join(dir, 'project/.ethlete/design');
  await writeFiles(join(design, product.id), filesOf(product));
  const entry = product.isSdk ? { base: '@ethlete/components' } : {};
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { [product.id]: entry } }));
  const { page } = await launchCanvasApp(t, { dir, project: join(dir, 'project') });
  const canvas = await waitFor(
    async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
    'the canvas',
  );
  const open = async (name) => {
    await page.locator(`nav[aria-label="Explorer"] [title="${name}"]`).first().click({ timeout: 90_000 });
    const views = canvas.locator(`et-${name.toLowerCase()}-view`);
    await views.first().waitFor({ state: 'attached', timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_200);
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${product.id}-${name.toLowerCase()}.png`) });
    }

    return views;
  };

  return { page, canvas, open };
};

/** The faces, of all bundled fonts at their boldest, whose sample leaves its column in one of `views`. */
const facesOutside = (views) =>
  views.evaluateAll(async (elements, fonts) => {
    const outside = [];
    for (const { family, fallback, weights } of fonts) {
      await document.fonts.load(`${weights[1]} 20px '${family}'`);
      for (const face of elements.flatMap((view) => [...view.querySelectorAll('et-type-face')])) {
        const sample = face.querySelector('div');
        sample.style.fontFamily = `'${family}', ${fallback}`;
        sample.style.fontWeight = weights[1];
        const range = document.createRange();
        range.selectNodeContents(sample);
        const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
        if (right > face.getBoundingClientRect().right + 0.5) outside.push(family);
      }
    }

    return [...new Set(outside)];
  }, FONTS);

const paintOf = (element) => {
  const { backgroundColor, color, outlineColor, opacity } = getComputedStyle(element);

  return { fill: backgroundColor, text: color, ring: outlineColor, opacity };
};

/** What the SDK's filled button of the direction paints in each forced state. */
const buttonStatesOf = async ({ page, canvas }, button) => {
  await button.evaluate((element) => element.setAttribute('data-probe', ''));
  const cdp = await page.context().newCDPSession(canvas);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = (node) => {
    if (node.attributes?.includes('data-probe')) return node.nodeId;
    for (const child of [...(node.children ?? []), ...(node.contentDocument ? [node.contentDocument] : [])]) {
      const found = find(child);
      if (found) return found;
    }

    return null;
  };
  const nodeId = find(root);
  assert.ok(nodeId, 'the button is found');
  const states = {};
  for (const [name, forcedPseudoClasses] of Object.entries({
    Standard: [],
    Darüber: ['hover'],
    Fokus: ['focus', 'focus-visible'],
    Gedrückt: ['hover', 'active'],
  })) {
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses });
    await page.waitForTimeout(400);
    states[name] = await button.evaluate(paintOf);
  }
  await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  await button.evaluate((element) => (element.disabled = true));
  await page.waitForTimeout(400);
  states['Deaktiviert'] = await button.evaluate(paintOf);
  await button.evaluate((element) => (element.disabled = false));
  await cdp.detach();

  return states;
};

const channelsOf = (color) => {
  const values = color.match(/[\d.]+/gu).map(Number);

  return (color.startsWith('color(') ? values.map((value, at) => (at < 3 ? value * 255 : value)) : values).slice(0, 3);
};
const isNear = (a, b) => channelsOf(a).every((value, at) => Math.abs(value - channelsOf(b)[at]) <= 1.5);

for (const product of PRODUCTS) {
  test(
    `${product.id}: the Schrift, Farben and Richtung views are readable and show the real values`,
    { timeout: 240_000 },
    async (t) => {
      const { page, canvas, open } = await studioOf(t, product);
      const [look] = product.looks;
      const failures = [];
      const check = (isRight, what) => isRight || failures.push(what);

      const schrift = await open('Schrift');
      const rooms = await schrift.first().evaluate((view) =>
        [...view.querySelectorAll('.border-t')].map((row) => {
          const label = document.createRange();
          label.selectNodeContents(row.querySelector('span'));
          const box = row.getBoundingClientRect();
          const text = label.getBoundingClientRect();
          const scale = box.height / row.offsetHeight;

          return Math.min(text.top - box.top, box.bottom - text.bottom) / scale;
        }),
      );
      assert.equal(rooms.length, 8);
      check(Math.min(...rooms) >= 8, `room to the rule: ${rooms.map(Math.round)}`);
      check(!(await facesOutside(schrift)).length, `Schrift: outside the column: ${await facesOutside(schrift)}`);

      const richtung = await open('Richtung');
      await waitFor(async () => (await richtung.count()) === 3, 'the adopted direction and both proposals');
      const texts = await richtung.allInnerTexts();
      const words = texts.join('\n');
      check(texts[0].includes(`Überschrift · ${look.heading.weight}`), 'Richtung: the weight of the adopted one');
      for (const { heading } of product.looks)
        check(words.includes(`Überschrift · ${heading.weight}`), `Richtung: weight ${heading.weight}`);
      check(!words.includes('Überschrift · 700'), 'Richtung: a weight no direction has');
      const button = richtung
        .filter({ hasText: look.colors.primary })
        .first()
        .locator('[etSiteSection="Button gefüllt"]');
      const real = product.isSdk ? await buttonStatesOf({ page, canvas }, button) : null;
      const outside = await facesOutside(richtung);
      check(!outside.length, `Richtung: outside the column: ${outside}`);

      const farben = (await open('Farben')).first();
      if (real) {
        const ground = await farben.evaluate((view) => getComputedStyle(view.firstElementChild).backgroundColor);
        const swatches = await farben.locator('section:has(> h3:text-is("Primär")) span').all();
        assert.equal(swatches.length, 5);
        const cells = await Promise.all(swatches.map((swatch) => swatch.evaluate(paintOf)));
        const hex = look.colors.background;
        const wanted = `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
        check(isNear(ground, wanted), `Farben: the ground is ${ground}, picked ${wanted}`);
        t.diagnostic(JSON.stringify({ real, cells }));
        for (const [at, [name, state]] of Object.entries(real).entries()) {
          for (const key of name === 'Fokus' ? ['fill', 'text', 'ring'] : ['fill', 'text'])
            check(isNear(cells[at][key], state[key]), `${name} ${key}: ${cells[at][key]}, SDK ${state[key]}`);
          check(cells[at].opacity === state.opacity, `${name} opacity: ${cells[at].opacity}, SDK ${state.opacity}`);
        }
      }
      assert.deepEqual(failures, []);
    },
  );
}
