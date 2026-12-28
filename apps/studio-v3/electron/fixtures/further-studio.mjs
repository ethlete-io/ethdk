import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './canvas-app.mjs';
import { checkedInCase } from './case-dir.mjs';
import { pageTreesIn } from './explorer-rows.mjs';

const fakeAgent = fileURLToPath(new URL('../../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
export const BOTH = ['desktop', 'phone'];

const card = (title, text) => `<article class="karte"><h3>${title}</h3><p>${text}</p></article>`;
const cards = (entries) => `<div class="reihe">${entries.map(([title, text]) => card(title, text)).join('')}</div>`;
const CARD_CSS =
  '.reihe { display: flex; flex-wrap: wrap; gap: 16px; } .karte { flex: 1 1 200px; padding: 20px; border: 1px solid currentColor; border-radius: 8px; } .karte h3 { margin: 0 0 8px; font-size: 22px; } .karte p { margin: 0; font-size: 18px; }';
const SECTION_CSS = `section { padding: 32px 24px; } h1 { margin: 0 0 16px; font-size: 40px; } h2 { margin: 0 0 16px; font-size: 28px; } ${CARD_CSS}`;

export const CASES = [
  {
    id: 'lagerleitstand',
    header: { id: 'navigation', name: 'Navigation' },
    startRow: 'Kennzahlen',
    pages: [
      {
        name: 'Schichten',
        wish: 'Vor dem Dienst sehen, wer heute mit mir arbeitet',
        id: 'schichten',
        section: { id: 'besetzung', name: 'Besetzung' },
        text: 'Wer heute arbeitet',
        html: `<main class="seite"><section data-section="uebersicht" data-name="Übersicht"><h1>Wer heute arbeitet</h1>@for (schicht of schichten; track schicht) {<p>{{ schicht }}</p>}</section>
<section data-section="besetzung" data-name="Besetzung"><h2>Besetzung</h2>${cards([
          ['Halle A', 'Vier Leute'],
          ['Halle B', 'Sechs Leute'],
          ['Rampe', 'Zwei Leute'],
        ])}</section></main>`,
        source: "export class Inhalt { schichten = ['Früh ab 6 Uhr', 'Spät ab 14 Uhr']; }",
      },
      {
        name: 'Berichte',
        wish: 'Den Versand der letzten Monate vergleichen',
        id: 'berichte',
        section: { id: 'monate', name: 'Monate' },
        text: 'Versand im Rückblick',
        html: `<main class="seite"><section data-section="monate" data-name="Monate"><h1>Versand im Rückblick</h1>${cards(
          [
            ['Oktober', '1.204 Pakete'],
            ['November', '1.830 Pakete'],
            ['Dezember', '2.417 Pakete'],
          ],
        )}</section></main>`,
      },
    ],
  },
  {
    id: 'tischlerei',
    header: { id: 'kopf', name: 'Kopfzeile' },
    startRow: 'Fragen',
    pages: [
      {
        name: 'Team',
        wish: 'Die Menschen kennenlernen, die mein Möbel bauen',
        id: 'team',
        section: { id: 'leute', name: 'Leute' },
        text: 'Die Menschen an der Hobelbank',
        html: `<section data-section="leute" data-name="Leute"><h1>Die Menschen an der Hobelbank</h1>${cards([
          ['Anna', 'Meisterin'],
          ['Josef', 'Geselle'],
          ['Mia', 'Im zweiten Lehrjahr'],
        ])}</section>
<section data-section="lehre" data-name="Lehre"><h2>Lerne bei uns</h2><p>Jedes Jahr im September.</p></section>`,
      },
      {
        name: 'Holzarten',
        wish: 'Herausfinden, welches Holz zu mir passt',
        id: 'holzarten',
        section: { id: 'hoelzer', name: 'Hölzer' },
        text: 'Womit wir bauen',
        html: `<section data-section="hoelzer" data-name="Hölzer"><h1>Womit wir bauen</h1><ul>@for (holz of hoelzer; track holz) {<li>{{ holz }}</li>}</ul></section>`,
        source: "export class Inhalt { hoelzer = ['Eiche', 'Esche', 'Kirsche']; }",
      },
    ],
  },
];

export const alternativeOf = (dir, key, { html, css, source, more = {} }) => ({
  [`${dir}/${key}.html`]: html,
  [`${dir}/${key}.css`]: css,
  ...(source ? { [`${dir}/${key}.component.ts`]: source } : {}),
  [`${dir}/${key}.json`]: JSON.stringify({ name: `Weg ${key}`, why: 'Weil.', recommended: key === 'a', ...more }),
});

const briefOf = (pages, met = 0) => ({
  idea: 'Produkt A',
  wishes: pages.map(({ wish }, at) => ({ text: wish, met: at < met })),
});

/** The open wish that the further page `name` meets. */
export const wishOf = (name) => CASES.flatMap(({ pages }) => pages).find((page) => page.name === name).wish;

/** The turn that draws `page` as two whole variants; b has a line of its own. */
export const pageTurnOf = ({ name, wish, id, html, source }) => {
  const dir = `pages/${id}/layouts-round-1`;
  const more = { page: { name } };
  const pages = CASES.map((one) => one.pages).find((all) => all.some((page) => page.id === id));

  return {
    said: wish,
    say: 'Zwei Wege gezeichnet.',
    files: {
      ...alternativeOf(dir, 'a', { html, css: SECTION_CSS, source, more }),
      ...alternativeOf(dir, 'b', {
        html: html.replace('</section>', '<p>Nur im zweiten Weg</p></section>'),
        css: SECTION_CSS,
        source,
        more,
      }),
      ...(pages && {
        'start/brief.json': JSON.stringify(briefOf(pages, pages.findIndex((page) => page.id === id) + 1)),
      }),
    },
  };
};

export const productOf = async (dir, { id, pages }) => {
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  for (const file of ['adopted.json', 'agent-sessions.json']) await rm(join(product, 'start', file), { force: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await writeFile(join(product, 'start/brief.json'), JSON.stringify(briefOf(pages)));
  const round = join(product, 'pages/start/layouts-round-1');
  const why = JSON.parse(await readFile(join(round, 'seite.json'), 'utf8'));
  for (const type of ['html', 'css', 'component.ts'])
    await cp(join(round, `seite.${type}`), join(round, `zweite.${type}`));
  await writeFile(join(round, 'zweite.json'), JSON.stringify({ ...why, name: 'Zweite', recommended: false }));

  return { project, product };
};

export const studioOf = async (t, one, { args, prepare, launcher } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-further-flow-'));
  const { project, product } = await productOf(dir, one);
  await prepare?.(product);
  const script = join(dir, 'script.json');
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));
  let running = await launchCanvasApp(t, { dir, project, args, launcher });
  const { page } = running;
  t.after(() => running.stop());
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  // Read at each use: a reload replaces the frame.
  const canvasFrame = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  await waitFor(async () => canvasFrame(), 'the canvas');
  const tree = pageTreesIn(page);
  const labels = () => tree.locator('.et-tree-node-label');
  const row = (name) => labels().filter({ has: page.locator(`[title="${name}"]`) });
  const box = (id) => canvasFrame().locator(`[data-frame-box="${id}"]`);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const fit = async () => {
    await button('Einpassen').click();
    await page.waitForTimeout(1_000);
  };
  const shows = (id, text) =>
    waitFor(
      async () => (await box(id).locator('[data-ready]').count()) > 0 && (await box(id).innerText()).includes(text),
      `${id} shows ${text}`,
      60_000,
    );
  const file = async (name, clip) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`), ...(clip ? { clip } : {}) });
  };

  return {
    page,
    /** Stops this Studio and starts a new one on the same product; resolves with its window. */
    restart: async () => {
      await running.stop();
      running = await launchCanvasApp(t, { dir, project, args, launcher });

      return running.page;
    },
    project,
    product,
    row,
    box,
    boxes: () =>
      canvasFrame()
        .locator('[data-frame-box]')
        .evaluateAll((all) => all.map((one) => one.getAttribute('data-frame-box'))),
    button,
    fit,
    shows,
    read: (path) => readFile(join(product, path), 'utf8'),
    file,
    script: (entries) => writeFile(script, JSON.stringify(entries)),
    titles: () =>
      tree.locator('.et-tree-node-label [title]').evaluateAll((all) => all.map((label) => label.getAttribute('title'))),
    chosen: () =>
      tree
        .locator('[role="treeitem"][aria-selected="true"]')
        .evaluateAll((all) => all.map((item) => item.querySelector('[title]')?.getAttribute('title'))),
    shot: async (name) => {
      await fit();
      await file(name);
    },
    /** The phone frame of the shown page at its real 390 px. */
    phoneShot: async (name) => {
      await page.setViewportSize({ width: 1280, height: 1600 });
      const at = await box('page:phone').boundingBox();
      await page.evaluate(
        ({ x, y }) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          const scale = view.scale();
          const rect = document.querySelector('et-canvas').getBoundingClientRect();
          const left = (x - rect.x - view.tx()) / scale;
          const top = (y - rect.y - view.ty()) / scale;
          view.scale.set(1);
          view.tx.set(40 - left);
          view.ty.set(80 - top);
        },
        { x: at.x, y: at.y },
      );
      await page.waitForTimeout(800);
      await file(
        name,
        await box('page:phone')
          .boundingBox()
          .then((now) => ({ ...now, height: Math.min(now.height, 1500) })),
      );
      await page.setViewportSize({ width: 1280, height: 900 });
    },
    say: async (text) => {
      await page.locator('textarea').last().fill(text);
      await button('Senden').click();
      await page.getByText(text).first().waitFor();
    },
    /** Sends the wish that the further page `name` meets: by the open next-page question, else by its chip. */
    build: async (name) => {
      const wish = wishOf(name);
      const chip = page.locator('et-chat-panel').getByRole('button', { name: wish, exact: true });
      const option = page.locator('et-chat-panel').getByRole('radio', { name: wish, exact: true }).last();
      await waitFor(
        async () =>
          ((await option.count()) > 0 && (await option.isEnabled())) || (await chip.isVisible()),
        `the offer of ${wish}`,
        60_000,
      );
      if (await chip.isVisible()) return chip.click();
      await option.click();
      await button('Antworten').last().click();
    },
    take: async (prefix) => {
      await fit();
      await page
        .locator(`[data-chip="${prefix}:desktop"] [role="button"]:not([aria-disabled])`)
        .click({ timeout: 60_000 });
      await button(prefix.startsWith('new:') ? 'Einfügen' : 'Übernehmen').click();
    },
  };
};
