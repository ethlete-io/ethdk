import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
const BOTH = ['desktop', 'phone'];

const card = (title, text) => `<article class="karte"><h3>${title}</h3><p>${text}</p></article>`;
const cards = (entries) => `<div class="reihe">${entries.map(([title, text]) => card(title, text)).join('')}</div>`;
const CARD_CSS =
  '.reihe { display: flex; flex-wrap: wrap; gap: 16px; } .karte { flex: 1 1 200px; padding: 20px; border: 1px solid currentColor; border-radius: 8px; } .karte h3 { margin: 0 0 8px; font-size: 22px; } .karte p { margin: 0; font-size: 18px; }';
const SECTION_CSS = `section { padding: 32px 24px; } h1 { margin: 0 0 16px; font-size: 40px; } h2 { margin: 0 0 16px; font-size: 28px; } ${CARD_CSS}`;

const CASES = [
  {
    id: 'lagerleitstand',
    header: { id: 'navigation', name: 'Navigation' },
    startRow: 'Kennzahlen',
    pages: [
      {
        name: 'Schichten',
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
        id: 'holzarten',
        section: { id: 'hoelzer', name: 'Hölzer' },
        text: 'Womit wir bauen',
        html: `<section data-section="hoelzer" data-name="Hölzer"><h1>Womit wir bauen</h1><ul>@for (holz of hoelzer; track holz) {<li>{{ holz }}</li>}</ul></section>`,
        source: "export class Inhalt { hoelzer = ['Eiche', 'Esche', 'Kirsche']; }",
      },
    ],
  },
];

const alternativeOf = (dir, key, { html, css, source, more = {} }) => ({
  [`${dir}/${key}.html`]: html,
  [`${dir}/${key}.css`]: css,
  ...(source ? { [`${dir}/${key}.component.ts`]: source } : {}),
  [`${dir}/${key}.json`]: JSON.stringify({ name: `Weg ${key}`, why: 'Weil.', recommended: key === 'a', ...more }),
});

/** The turn that draws `page` as two whole variants; b has a line of its own. */
const pageTurnOf = ({ name, id, html, source }) => {
  const dir = `pages/${id}/layouts-round-1`;
  const more = { page: { name } };

  return {
    when: `Bau die Seite ${name}.`,
    say: 'Zwei Wege gezeichnet.',
    files: {
      ...alternativeOf(dir, 'a', { html, css: SECTION_CSS, source, more }),
      ...alternativeOf(dir, 'b', {
        html: html.replace('</section>', '<p>Nur im zweiten Weg</p></section>'),
        css: SECTION_CSS,
        source,
        more,
      }),
    },
  };
};

const productOf = async (dir, { id, pages }) => {
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  for (const file of ['adopted.json', 'agent-sessions.json']) await rm(join(product, 'start', file), { force: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const brief = JSON.parse(await readFile(join(product, 'start/brief.json'), 'utf8'));
  await writeFile(
    join(product, 'start/brief.json'),
    JSON.stringify({ ...brief, pages: pages.map(({ name }) => name) }),
  );
  const round = join(product, 'pages/start/layouts-round-1');
  const why = JSON.parse(await readFile(join(round, 'seite.json'), 'utf8'));
  for (const type of ['html', 'css', 'component.ts'])
    await cp(join(round, `seite.${type}`), join(round, `zweite.${type}`));
  await writeFile(join(round, 'zweite.json'), JSON.stringify({ ...why, name: 'Zweite', recommended: false }));

  return { project, product };
};

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-further-flow-'));
  const { project, product } = await productOf(dir, one);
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
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = await waitFor(
    async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
    'the canvas',
  );
  const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
  const labels = () => tree.locator('.et-tree-node-label');
  const row = (name) => labels().filter({ has: page.locator(`[title="${name}"]`) });
  const box = (id) => canvas.locator(`[data-frame-box="${id}"]`);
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
    product,
    row,
    box,
    button,
    fit,
    shows,
    read: (path) => readFile(join(product, path), 'utf8'),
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
    take: async (prefix) => {
      await fit();
      await page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
      await button('Übernehmen').click();
    },
  };
};

for (const one of CASES) {
  test(
    `${one.id}: two further pages by real buttons, a section round on one, and the header of all three pages`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, row, button, shows, read, shot } = studio;
      const [first, second] = one.pages;
      const assertPage = async ({ name, section }, step) => {
        await page.waitForTimeout(1_000);
        const titles = await studio.titles();
        const chosen = await studio.chosen();
        t.diagnostic(`${step}: ${chosen.join()} of ${titles.join(' | ')}`);
        assert.ok(titles.includes(name) && titles.includes(section.name), `${step}: ${titles.join(' | ')}`);
        assert.ok(chosen.length === 1 && [name, section.name].includes(chosen[0]), `${step}: chosen ${chosen.join()}`);
      };
      const build = async (further, step) => {
        await button(`${further.name} bauen`).click({ timeout: 60_000 });
        for (const id of ['a', 'b']) for (const device of BOTH) await shows(`r1:${id}:${device}`, further.text);
        await shot(`${step}-round`);
        await studio.take('r1:b');
        for (const device of BOTH) await shows(`page:${device}`, 'Nur im zweiten Weg');
        await assertPage(further, `${step}: picked`);
        await shot(`${step}-picked`);
        await studio.phoneShot(`${step}-picked-390`);
      };

      await studio.script([pageTurnOf(first), pageTurnOf(second)]);
      await shows('r1:seite:desktop', '');
      await shot('1-start-round');
      await studio.take('r1:seite');
      await row(one.startRow).first().waitFor({ timeout: 60_000 });
      await shows('page:desktop', '');
      await shot('2-start-picked');

      await build(first, '3-first');

      const { id, name } = first.section;
      const wish = 'Etwas Ruhigeres, bitte.';
      const dir = `pages/${first.id}/${id}-round-1`;
      const round = { css: 'h2 { margin: 0; padding: 32px 24px; font-size: 32px; }' };
      await studio.script([
        {
          when: wish,
          say: 'Drei Alternativen gezeichnet.',
          files: {
            ...alternativeOf(dir, 'a', { ...round, html: '<h2>Ruhig und kurz</h2>', more: { replace: true } }),
            ...alternativeOf(dir, 'b', { ...round, html: '<h2>Ruhig und klar</h2>', more: { replace: true } }),
            ...alternativeOf(dir, 'c', { ...round, html: '<h2>Ruhig und still</h2>', more: { replace: true } }),
          },
        },
        pageTurnOf(second),
      ]);
      await row(name).last().click();
      await button('Durch etwas anderes ersetzen').click();
      await studio.say(wish);
      for (const device of BOTH) await shows(`section:${id}:r1:b:${device}`, 'Ruhig und klar');
      await assertPage(first, 'section round');
      await shot('4-section-round');
      await studio.take(`section:${id}:r1:b`);
      for (const device of BOTH) await shows(`page:${device}`, 'Ruhig und klar');
      await assertPage(first, 'section picked');
      await shot('5-section-picked');
      await studio.phoneShot('5-section-picked-390');

      await row(first.name).first().click();
      await build(second, '6-second');

      await row('Startseite').first().click();
      const start = await read('pages/start/page.html');
      const tag = start.split('<').find((part) => part.includes(`data-section="${one.header.id}"`));
      const element = /studio-element-([\w-]+)/u.exec(tag)?.[1];
      assert.ok(element, 'the header is a component of the start page');
      const file = `elements/${element}/${element}.html`;
      const change = 'Schreib „Neu im Kopf“ dazu.';
      await studio.script([
        { when: change, say: 'Der Kopf ist geändert.', files: { [file]: `${await read(file)}<b>Neu im Kopf</b>` } },
      ]);
      await row(one.header.name).first().click();
      await studio.say(change);
      for (const device of BOTH) await shows(`page:${device}`, 'Neu im Kopf');
      await shot('7-start-new-header');
      for (const [index, further] of [first, second].entries()) {
        await row(further.name).first().click();
        for (const device of BOTH) await shows(`page:${device}`, 'Neu im Kopf');
        await shows('page:desktop', index ? 'Nur im zweiten Weg' : 'Ruhig und klar');
        await assertPage(further, `${further.name} with the new header`);
        await shot(`${8 + index}-${further.id}-new-header`);
        await studio.phoneShot(`${8 + index}-${further.id}-new-header-390`);
      }
      const titles = await studio.titles();
      for (const title of ['Startseite', first.name, second.name]) assert.ok(titles.includes(title), title);
    },
  );
}
