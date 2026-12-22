import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const baustein = (dir, id, { name, tag, html, css = '', source, ...rest }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, ...rest }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  ...(source ? { [`${dir}/${id}/${id}.component.ts`]: source } : {}),
});

const SHOP = {
  'pages/start/page.html':
    '<section studio-element-regal data-section="regal" data-name="Regal" class="abend" [titel]="titel"></section>',
  'pages/start/page.css':
    'body { font-family: Georgia, serif; } .abend { display: block; padding: 48px; background: rgb(38, 30, 24); color: rgb(250, 240, 225); }',
  'pages/start/page.component.ts': "export class Seite { protected readonly titel = 'Frisch geröstet'; }",
  ...baustein('elements', 'regal', {
    name: 'Regal',
    page: 'start',
    tag: 'section',
    html: `<h2>{{ titel() }} <em studio-component-siegel class="siegel"></em></h2>
<ul class="reihe">@for (sorte of sorten; track sorte.name) {<li studio-component-sorte [name]="sorte.name" [preis]="sorte.preis"></li>}</ul>
<div studio-component-hinweis [titel]="titel()"><p class="text">Versand ab {{ grenze }} Euro frei</p></div>`,
    css: 'h2 { font-size: 40px; margin: 0 0 24px; } .reihe { list-style: none; margin: 0 0 32px; padding: 0; display: grid; gap: 16px; } .reihe > li { border-top: 3px solid rgb(214, 140, 60); } .text { margin: 8px 0 0; color: rgb(214, 140, 60); }',
    source:
      "export class Regal { public titel = input.required<string>(); protected readonly grenze = 39; protected readonly sorten = [{ name: 'Huila', preis: 14 }, { name: 'Nyeri', preis: 17 }]; }",
  }),
  ...baustein('components', 'siegel', {
    name: 'Siegel',
    tag: 'em',
    html: 'Bio',
    css: ':host { position: absolute; top: 24px; right: 24px; font-size: 18px; border: 2px solid currentColor; border-radius: 6px; padding: 4px 10px; }',
  }),
  ...baustein('components', 'sorte', {
    name: 'Sorte',
    tag: 'li',
    html: '<b class="name">{{ name() }}</b><span class="preis">{{ preis() }} Euro</span>',
    css: ':host { display: flex; justify-content: space-between; padding: 20px 0; font-size: 22px; } :host-context(.abend) .preis { color: rgb(120, 220, 160); }',
    source: 'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); }',
  }),
  ...baustein('components', 'hinweis', {
    name: 'Hinweis',
    tag: 'div',
    html: '<h3>{{ titel() }}</h3><ng-content />',
    css: ':host { display: block; padding: 24px; background: rgb(60, 48, 38); border-radius: 12px; font-size: 20px; } h3 { margin: 0; font-size: 24px; }',
    source: 'export class Hinweis { public titel = input.required<string>(); }',
  }),
};

const CLUB = {
  'pages/start/page.html':
    '<main studio-element-spieltag data-section="spieltag" data-name="Spieltag"></main><nav data-section="leiste" data-name="Leiste" data-only="phone" class="leiste"><div studio-component-ziele [aktiv]="1"></div></nav>',
  'pages/start/page.css':
    'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); } .leiste { display: none; } @media (max-width: 600px) { .leiste { display: block; position: fixed; inset: auto 0 0; background: rgb(20, 40, 90); color: white; } }',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...baustein('elements', 'spieltag', {
    name: 'Spieltag',
    page: 'start',
    tag: 'main',
    html: `<h1>Spieltag</h1>@for (spiel of spiele; track spiel.gast) {<article studio-component-spiel [gast]="spiel.gast" [heim]="spiel.heim"></article>}
<aside studio-component-kasten><strong>{{ gruss }}</strong></aside>`,
    css: ':host { display: block; padding: 32px; } h1 { font-size: 48px; margin: 0 0 24px; }',
    source:
      "export class Spieltag { protected readonly gruss = 'Kommt vorbei'; protected readonly spiele = [{ gast: 'Nord', heim: true }, { gast: 'Süd', heim: false }]; }",
  }),
  ...baustein('components', 'spiel', {
    name: 'Spiel',
    tag: 'article',
    html: '<b>Gegen {{ gast() }}</b>@if (heim()) {<span class="heim">Heimspiel</span>}',
    css: ':host { display: flex; gap: 16px; align-items: center; padding: 20px; margin-bottom: 12px; border-left: 6px solid rgb(200, 30, 40); background: rgb(240, 243, 250); font-size: 22px; } .heim { color: rgb(200, 30, 40); }',
    source: 'export class Spiel { public gast = input.required<string>(); public heim = input.required<boolean>(); }',
  }),
  ...baustein('components', 'kasten', {
    name: 'Kasten',
    tag: 'aside',
    html: '<p>Vereinsheim</p><ng-content select="strong" />',
    css: ':host { display: block; padding: 24px; border: 2px solid rgb(20, 40, 90); font-size: 20px; } p { margin: 0 0 8px; }',
  }),
  ...baustein('components', 'ziele', {
    name: 'Ziele',
    tag: 'div',
    html: '@for (ziel of ziele; track ziel; let i = $index) {<a [class.aktiv]="i === aktiv()">{{ ziel }}</a>}',
    css: ':host { display: flex; justify-content: space-around; padding: 18px 0; font-size: 18px; } .aktiv { color: rgb(255, 210, 60); }',
    source:
      "export class Ziele { public aktiv = input.required<number>(); protected readonly ziele = ['Start', 'Spiele', 'Team']; }",
  }),
};

const BOTH = ['desktop', 'phone'];
const CASES = [
  {
    name: 'shop',
    files: SHOP,
    alone: [
      {
        id: 'sorte',
        row: 'Sorte',
        text: 'Huila14 Euro',
        styles: { '.preis': ['color', 'rgb(120, 220, 160)'], '': ['borderTopWidth', '3px'] },
      },
      {
        id: 'hinweis',
        row: 'Hinweis',
        text: 'Frisch geröstetVersand ab 39 Euro frei',
        styles: { '.text': ['color', 'rgb(214, 140, 60)'] },
      },
      { id: 'siegel', row: 'Siegel', text: 'Bio', styles: { '': ['color', 'rgb(250, 240, 225)'] } },
    ],
  },
  {
    name: 'club',
    files: CLUB,
    alone: [
      { id: 'spiel', row: 'Spiel', text: 'Gegen NordHeimspiel', styles: { '.heim': ['color', 'rgb(200, 30, 40)'] } },
      { id: 'kasten', row: 'Kasten', text: 'VereinsheimKommt vorbei', styles: { '': ['borderTopWidth', '2px'] } },
      {
        id: 'ziele',
        row: 'Ziele',
        text: 'StartSpieleTeam',
        devices: ['phone'],
        styles: { '.aktiv': ['color', 'rgb(255, 210, 60)'] },
      },
    ],
  },
];

const openProduct = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-bausteine-alone-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, files);
  await Promise.all(
    ['elements/liste', 'components/karte'].map((unused) => rm(join(product, unused), { recursive: true })),
  );
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
  const start = tree.locator('[role="treeitem"]').first();
  await waitFor(async () => (await start.getAttribute('aria-expanded')) !== null, 'the page row can open');
  if ((await start.getAttribute('aria-expanded')) === 'false') await start.locator('et-tree-marker').click();
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const pick = (row) =>
    tree
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${row}"]`) })
      .first()
      .click({ timeout: 60_000 });
  const shownOf = (id, selectors) =>
    canvas()
      .locator('[data-frame-box]')
      .evaluateAll(
        (frames, { id, selectors }) =>
          frames.map((frame) => {
            const host = frame.querySelector('[data-design-host]');
            const target = [...host.querySelectorAll(`[studio-component-${id}]`)].find(
              (element) => element.getClientRects().length,
            );
            const box = frame.querySelector('[data-frame-scroll]');

            return {
              frame: frame.dataset.frameBox,
              text: host.innerText.replace(/\s*\n\s*/gu, '').trim(),
              own: target?.innerText.replace(/\s*\n\s*/gu, '').trim(),
              styles: selectors.map(([selector, name]) => {
                const element = selector ? target?.querySelector(selector) : target;

                return element && getComputedStyle(element)[name];
              }),
              height: Math.round(target?.getBoundingClientRect().height ?? 0) > 0,
              fits: box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth,
              error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
            };
          }),
        { id, selectors },
      );
  const expectAlone = async ({ id, text, devices = BOTH, styles = {} }) => {
    const selectors = Object.entries(styles).map(([selector, [name]]) => [selector, name]);
    const expected = devices.map((device) => ({
      frame: `component-${id}:${device}`,
      text,
      own: text,
      styles: Object.values(styles).map(([, value]) => value),
      height: true,
      fits: true,
      error: null,
    }));
    let last = null;
    await waitFor(
      async () => {
        last = await shownOf(id, selectors);

        return JSON.stringify(last) === JSON.stringify(expected);
      },
      `${id} alone`,
      30_000,
    ).catch(() => assert.deepEqual(last, expected));
  };

  return { page, product, canvas, pick, expectAlone };
};

for (const { name, files, alone } of CASES) {
  test(
    `a component of the split ${name} page picked in the Explorer stands alone, with the inputs, projected content and context css of its first use`,
    { timeout: 300_000 },
    async (t) => {
      const { page, pick, expectAlone } = await openProduct(t, files);
      for (const expected of alone) {
        await pick(expected.row);
        await expectAlone(expected);
        if (shotDir) await page.screenshot({ path: join(shotDir, `alone-${name}-${expected.id}.png`) });
      }
    },
  );
}

test(
  'a component alone follows an edit of its files and of its page, says when the page stops showing it, and shows its own late error',
  { timeout: 300_000 },
  async (t) => {
    const { product, canvas, pick, expectAlone } = await openProduct(t, SHOP);
    const [sorte] = CASES[0].alone;
    const edit = async (file, from, to) => {
      const path = join(product, file);
      const text = await readFile(path, 'utf8');
      assert.ok(text.includes(from), `${file}: ${from}`);
      await writeFile(path, text.replace(from, to));
    };
    await pick(sorte.row);
    await expectAlone(sorte);
    await edit('components/sorte/sorte.html', '{{ name() }}', '{{ name() }} neu');
    await expectAlone({ ...sorte, text: 'Huila neu14 Euro' });
    await edit('elements/regal/regal.component.ts', "'Huila'", "'Antigua'");
    await expectAlone({ ...sorte, text: 'Antigua neu14 Euro' });
    await edit('elements/regal/regal.html', 'of sorten;', 'of sorten.slice(grenze);');
    await waitFor(
      async () => (await canvas().locator('[data-alone-missing]').count()) === 2,
      'the note of a component the page does not show',
      30_000,
    );
    assert.equal(await canvas().locator('[data-design-host]').first().innerText(), '');
    await edit('elements/regal/regal.html', '.slice(grenze)', '');
    await expectAlone({ ...sorte, text: 'Antigua neu14 Euro' });
    await edit(
      'components/sorte/sorte.component.ts',
      'public name',
      "protected spaeter() { void Promise.resolve().then(() => { throw new Error('Sorte lädt nicht'); }); } public name",
    );
    await edit('components/sorte/sorte.html', '<b class="name"', '<b class="name" (spaet)="spaeter()"');
    const errors = canvas().locator('[data-design-error]');
    await waitFor(
      async () => {
        await canvas().locator('[data-studio-alone] .name').first().dispatchEvent('spaet');

        return (await errors.first().textContent({ timeout: 500 })).endsWith('Sorte lädt nicht');
      },
      'the late error on the alone frame',
      30_000,
    );
    assert.equal(await errors.first().textContent(), 'components/sorte/sorte.component.ts: Sorte lädt nicht');
  },
);
