import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { drawingFrameOf, waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const WISHES = { own: 'Zeig mir das anders.', page: 'Und hier noch einmal anders.' };
const SCREEN_H = { desktop: 800, phone: 844 };
const DEVICES = Object.keys(SCREEN_H);
const VARIANTS = ['erste', 'zweite'];
const MARGIN = 24;

const part = (dir, id, { css = '', html, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; } ${css}`,
});
const section = (id, { name, ...more }) => part('elements', id, { name, tag: 'section', page: 'start', ...more });
const placed = (id, name) => `<section studio-element-${id} data-section="${id}" data-name="${name}"></section>`;

const PRODUCTS = [
  {
    name: 'dispatch',
    files: {
      'pages/start/page.html': placed('lage', 'Lage') + placed('touren', 'Touren') + placed('fahrer', 'Fahrer'),
      ...section('lage', { name: 'Lage', html: '<h1>Lage heute</h1>', css: ':host { height: 2600px; }' }),
      ...section('touren', { name: 'Touren', html: '<h2>Touren</h2><div studio-component-tour></div>' }),
      ...section('fahrer', { name: 'Fahrer', html: '<h2>Fahrer</h2>', css: ':host { height: 1500px; }' }),
      ...part('components', 'tour', {
        name: 'Tour',
        tag: 'div',
        html: '<p>Tour Nord</p><button et-button type="button">Freigeben</button>',
      }),
    },
    component: { id: 'tour', name: 'Tour' },
    target: 'Tour Nord',
    inside: '<p class="neu">Tour Nord</p><button et-button type="button">Freigeben</button>',
  },
  {
    name: 'orchard',
    files: {
      'pages/start/page.html': placed('ernte', 'Ernte') + placed('sorten', 'Sorten') + placed('weg', 'Weg'),
      ...section('ernte', { name: 'Ernte', html: '<h1>Ernte</h1>', css: ':host { height: 3400px; }' }),
      ...section('sorten', { name: 'Sorten', html: '<ul><li studio-component-apfel></li></ul>' }),
      ...section('weg', { name: 'Weg', html: '<h2>So kommst du her</h2>', css: ':host { height: 1800px; }' }),
      ...part('components', 'apfel', { name: 'Apfel', tag: 'li', html: '<h3>Boskoop</h3><p>Ab Oktober</p>' }),
    },
    component: { id: 'apfel', name: 'Apfel' },
    target: 'Boskoop',
    inside: '<h3 class="neu">Boskoop</h3><p>Ab Oktober</p>',
  },
];

const [, orchard] = PRODUCTS;
const COLORS = {
  primary: '#355239',
  accent: '#8a5a2c',
  background: '#faf7f2',
  surface: '#efe9df',
  border: '#d6cdbd',
  text: '#22261f',
  textMuted: '#5f6459',
  success: '#2f7d4f',
  warning: '#a86a12',
  danger: '#b3322b',
  material: { alpha: 0.7, blur: 16, edge: 0.14 },
};
PRODUCTS.push({
  ...orchard,
  name: 'orchard without the SDK base',
  files: {
    ...orchard.files,
    '../config.json': JSON.stringify({ products: { 'produkt-a': {} } }),
    'foundations/colors/colors.json': JSON.stringify({
      round: 1,
      id: 'a',
      name: 'Laub',
      why: 'Ruhig.',
      recommended: true,
      colors: COLORS,
    }),
  },
});

const roundOf = ({ component: { id }, inside }, number) =>
  Object.fromEntries(
    VARIANTS.flatMap((variant, index) => {
      const at = `components/${id}/${id}-round-${number}/${variant}`;

      return [
        [`${at}.html`, inside + (index ? `<div class="hoch">Mehr ${number}</div>` : '')],
        [
          `${at}.css`,
          ':host { display: block; padding: 24px; } .neu { color: rgb(160 40 20); } .hoch { height: 1000px; background: rgb(235 225 205); color: black; }',
        ],
        [`${at}.json`, JSON.stringify({ name: variant, why: 'Weil.', recommended: !index })],
      ];
    }),
  );

const agentOf = async (t, product) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-own-view-'));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  await writeFile(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'claude'), 0o755);
  await writeFile(
    join(dir, 'script.json'),
    JSON.stringify([
      { when: WISHES.own, say: 'Zwei Wege.', files: roundOf(product, 1) },
      { when: WISHES.page, say: 'Noch zwei Wege.', files: roundOf(product, 2) },
      { when: 'bernommen', say: 'Gut.', files: {} },
    ]),
  );
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: [dir, before.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = before;
    await rm(dir, { recursive: true, force: true });
  });
};

for (const one of PRODUCTS) {
  const { name, files, component, target } = one;
  test(
    `the ${name}: a wish in the component's own view shows only the component, one on the page the page at its place`,
    { timeout: 400_000 },
    async (t) => {
      await agentOf(t, one);
      const app = await openProduct(t, files);
      const { page, canvas } = app;
      const box = (id) => canvas().locator(`[data-frame-box="${id}"]`);
      const fit = async () => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1500);
      };
      const shotAt = async (frameId, shot) => {
        await page.evaluate((wanted) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          const frame = view
            .layoutAt()(1)
            .frames.find(({ id }) => id === wanted);
          view.scale.set(1);
          view.tx.set(40 - (frame?.x ?? 0));
          view.ty.set(60 - (frame?.y ?? 0));
        }, frameId);
        await page.waitForTimeout(1000);
        await app.shot(`${name}-${shot}`);
      };
      const say = async (text) => {
        const field = page.getByLabel('Nachricht an den Agent');
        await field.fill(text);
        await field.press('Enter');
      };
      /** What a frame shows, in its own px: its size, the component in it and whether anything else of the page is seen. */
      const stateOf = (id) =>
        box(id).evaluate((frame, tag) => {
          const at = frame.getBoundingClientRect();
          const scale = at.height / frame.offsetHeight;
          const use = [...frame.querySelectorAll(`[${tag}]`)].find((element) => element.offsetHeight);
          if (!use?.querySelector('.neu')) return null;
          const { top, bottom, width } = use.getBoundingClientRect();
          const others = [...frame.querySelectorAll('h1, h2')].filter((element) =>
            element.checkVisibility({ visibilityProperty: true }),
          );

          return {
            width: frame.clientWidth,
            height: frame.clientHeight,
            use: { top: (top - at.top) / scale, bottom: (bottom - at.top) / scale, width: width / scale },
            others: others.length,
          };
        }, `studio-component-${component.id}`);
      const statesOf = (number, isDone) =>
        waitFor(
          async () => {
            const ids = VARIANTS.flatMap((variant) =>
              DEVICES.map((device) => `component:${component.id}:r${number}:${variant}:${device}`),
            );
            const states = await Promise.all(
              ids.map(async (id) => ((await box(id).count()) ? { id, ...(await stateOf(id)) } : null)),
            );

            return states.every((state) => state?.use && isDone(state)) ? states : null;
          },
          `round ${number} is drawn`,
          90_000,
        ).catch(async (error) => {
          await app.shot(`${name}-error`);
          const frames = await canvas()
            .locator('[data-frame-box]')
            .evaluateAll((all) => all.map((frame) => `${frame.dataset.frameBox} ${frame.clientHeight}`));
          throw new Error(`${error.message}: ${frames.join(', ')} ${app.errors.join('\n').slice(0, 800)}`);
        });

      await box('page:desktop').getByText(target, { exact: true }).waitFor({ timeout: 60_000 });
      await componentRowsIn(page, component.name).first().click();
      const own = box(drawingFrameOf(component.id));
      await own.getByText(target, { exact: true }).waitFor();
      await say(WISHES.own);
      const alone = await statesOf(
        1,
        ({ others, height, use }) => !others && Math.abs(use.bottom + MARGIN - height) <= 3,
      );
      t.diagnostic(JSON.stringify(alone));
      for (const { id, height, use, width } of alone) {
        assert.ok(Math.abs(use.top - MARGIN) <= 3, `${id} starts a margin above the component`);
        assert.ok(Math.abs(use.width + 2 * MARGIN - width) <= 3, `${id} is as wide as the component and its margins`);
        assert.equal(height > 1000, id.includes(':zweite:'), `${id} is as tall as its content`);
      }
      await fit();
      await app.shot(`${name}-own-fitted`);
      const picked = `component:${component.id}:r1:zweite:desktop`;
      for (const device of DEVICES) await shotAt(`component:${component.id}:r1:erste:${device}`, `own-${device}`);
      await fit();
      await page.locator(`[data-chip="${picked}"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await own.getByText('Mehr 1', { exact: true }).waitFor();
      await fit();
      await app.shot(`${name}-own-picked`);

      await app.pick('Startseite');
      const place = box('page:desktop').getByText(target, { exact: true });
      await place.waitFor();
      await fit();
      for (let click = 0; click < 2; click++) {
        const at = await place.boundingBox();
        await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
        await page.waitForTimeout(1000);
      }
      await say(WISHES.page);
      const onPage = await statesOf(2, ({ id, height }) => height === SCREEN_H[id.split(':').at(-1)]).then(() =>
        statesOf(2, ({ use, height }) => use.top >= -2 && use.top < height / 2),
      );
      t.diagnostic(JSON.stringify(onPage));
      for (const { id, width } of onPage) assert.equal(width, id.endsWith('desktop') ? 1280 : 390, id);
      await fit();
      await app.shot(`${name}-page-fitted`);
      for (const variant of VARIANTS)
        for (const device of DEVICES)
          await shotAt(`component:${component.id}:r2:${variant}:${device}`, `page-${variant}-${device}`);
    },
  );
}
