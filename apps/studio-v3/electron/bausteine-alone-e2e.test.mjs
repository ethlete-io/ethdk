import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { canvasProductOf, drawingFrameOf, launchCanvasApp, startPageTreeOf, waitFor } from './fixtures/canvas-app.mjs';
import { CLUB as CLUB_PAGE, openProduct as openSplit, SHOP as SHOP_PAGE } from './fixtures/split-canvas.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { openRowsIn, pageTreesIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { storedFilesIn } from './fixtures/stored-files.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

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
    section: 'Regal',
    sections: { desktop: 1, phone: 1 },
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
    section: 'Spieltag',
    sections: { desktop: 1, phone: 2 },
    phoneSection: 'Leiste',
    alone: [
      { id: 'spiel', row: 'Spiel', text: 'Gegen NordHeimspiel', styles: { '.heim': ['color', 'rgb(200, 30, 40)'] } },
      { id: 'kasten', row: 'Kasten', text: 'VereinsheimKommt vorbei', styles: { '': ['borderTopWidth', '2px'] } },
      {
        id: 'ziele',
        row: 'Ziele',
        text: 'StartSpieleTeam',
        device: 'phone',
        styles: { '.aktiv': ['color', 'rgb(255, 210, 60)'] },
      },
    ],
  },
];

/** A page at rest or one that is only measured stands in the canvas too, and may come first there. */
const SHOWN_HOST = '[data-frame-box] [data-design-host]';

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
  const open = async () => {
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await startPageTreeOf(page);
  };
  await open();
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const pick = (row) =>
    page
      .locator('nav[aria-label="Explorer"]')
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
  const expectAlone = async ({ id, text, device = 'desktop', styles = {} }) => {
    const selectors = Object.entries(styles).map(([selector, [name]]) => [selector, name]);
    const expected = [
      {
        frame: drawingFrameOf(id, device),
        text,
        own: text,
        styles: Object.values(styles).map(([, value]) => value),
        height: true,
        fits: true,
        error: null,
      },
    ];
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

  return { page, product, canvas, open, pick, expectAlone };
};

const TRIALS = {
  shop: { row: 'Sorte', id: 'sorte', start: 'Huila14 Euro', field: 'name', value: 'Probe', tried: 'Probe14 Euro' },
  club: { row: 'Spiel', id: 'spiel', start: 'Gegen NordHeimspiel', field: 'heim', tried: 'Gegen Nord' },
};

const PICTURES = { huila: [214, 140, 60], nyeri: [40, 120, 200] };
const solidPngOf = ([red, green, blue]) => {
  const png = new PNG({ width: 40, height: 40 });
  for (let at = 0; at < png.data.length; at += 4) png.data.set([red, green, blue, 255], at);

  return PNG.sync.write(png);
};
const mediaOf = (asset) => `<studio-media kind="image" ${asset} purpose="Sorte" aspect="1:1"></studio-media>`;

const TRIED_SHOP = {
  'assets/images.json': JSON.stringify({
    images: Object.fromEntries(Object.keys(PICTURES).map((id) => [id, { file: `images/${id}.png` }])),
  }),
  ...Object.fromEntries(Object.entries(PICTURES).map(([id, color]) => [`assets/images/${id}.png`, solidPngOf(color)])),
  'elements/regal/regal.html': `${SHOP['elements/regal/regal.html'].replace('[name]=', 'bild="huila" [name]=')}<footer>${Object.keys(
    PICTURES,
  )
    .map((id) => mediaOf(`asset="${id}" label="${id}"`))
    .join('')}</footer>`,
  'components/sorte/sorte.css': `${SHOP['components/sorte/sorte.css']} studio-media { width: 40px; }`,
  'components/sorte/sorte.html': `${mediaOf('[asset]="bild()"')}<b class="name">{{ geprueft() }}</b><span class="preis">{{ preis() }} Euro</span>`,
  'components/sorte/sorte.component.ts': `export class Sorte {
    public bild = input.required<string>();
    public name = input.required<string>();
    public preis = input.required<number>();
    protected geprueft() { if (this.name() === 'Bruch') throw new Error('Bruch im Namen'); return this.name(); }
  }`,
};

for (const { name, files } of CASES) {
  test(
    `an input of a component of the ${name} page is tried out and writes no file`,
    { timeout: 300_000 },
    async (t) => {
      const { row, id, start, field, value, tried } = TRIALS[name];
      const { turns } = await fakeClaude(t, [{ when: '', files: {}, say: 'Verstanden.' }]);
      const { page, product, canvas, open, pick, expectAlone } = await openProduct(t, {
        ...files,
        ...(name === 'shop' ? TRIED_SHOP : {}),
      });
      const inputs = page.locator('[data-section-stack="eingaben"]');
      assert.equal(await inputs.count(), 0);
      await pick(row);
      await expectAlone({ id, text: start });
      const before = await storedFilesIn(product, { encoding: 'base64' });
      const control = inputs.locator(`[data-input-field="${field}"] input`);
      const toggle = inputs.locator(`[data-input-field="${field}"]`).getByRole('switch');
      const change = () => (value ? control.fill(value) : toggle.click());
      await change();
      await expectAlone({ id, text: tried });
      if (shotDir) await page.screenshot({ path: join(shotDir, `inputs-${name}.png`) });
      await inputs.getByRole('button', { name: 'Zurücksetzen' }).click();
      await expectAlone({ id, text: start });
      await change();
      await expectAlone({ id, text: tried });
      await page.locator('nav[aria-label="Explorer"] [title="Startseite"]').first().click();
      await waitFor(async () => (await inputs.count()) === 0, 'the inputs go with the component');
      await pick(row);
      await expectAlone({ id, text: start });
      await change();
      await expectAlone({ id, text: tried });
      await page.reload();
      await open();
      await pick(row);
      await expectAlone({ id, text: start });
      assert.deepEqual(await storedFilesIn(product, { encoding: 'base64' }), before);
      if (name !== 'shop') return;
      const drawnColors = () =>
        canvas()
          .locator('[studio-component-sorte] img')
          .evaluateAll((images) =>
            images
              .filter((image) => image.checkVisibility({ visibilityProperty: true }) && image.naturalWidth)
              .map((image) => {
                const context = new OffscreenCanvas(1, 1).getContext('2d');
                context.drawImage(image, 0, 0, 1, 1);

                return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
              }),
          );
      const expectPicture = async (id) => {
        const expected = [PICTURES[id]];
        await waitFor(
          async () => JSON.stringify(await drawnColors()) === JSON.stringify(expected),
          `the picture ${id} in the drawing`,
          30_000,
        ).catch(async () => assert.deepEqual(await drawnColors(), expected));
      };
      await expectPicture('huila');
      await inputs.locator('[data-input-field="bild"] et-select').click();
      await page.locator('et-select-option').filter({ hasText: 'nyeri', visible: true }).click();
      await expectPicture('nyeri');
      if (shotDir) await page.screenshot({ path: join(shotDir, 'inputs-picture.png') });
      const list = inputs.locator('[data-input-field="bild"]').getByRole('combobox');
      await list.press('ArrowDown');
      await waitFor(async () => (await list.getAttribute('aria-expanded')) === 'true', 'the open list of pictures');
      await list.press('Escape');
      await waitFor(async () => (await list.getAttribute('aria-expanded')) !== 'true', 'the closed list of pictures');
      await expectPicture('nyeri');
      await inputs.getByRole('button', { name: 'Zurücksetzen' }).click();
      await expectPicture('huila');
      const errors = canvas().locator('[data-design-error]');
      await control.fill('Bruch');
      await waitFor(async () => (await errors.count()) === 1, 'the error a tried value causes');
      const message = page.getByLabel('Nachricht an den Agent');
      const sent = async () => (existsSync(turns) ? await readFile(turns, 'utf8') : '');
      const send = async (text) => {
        await message.fill(text);
        await message.press('Enter');
        await waitFor(async () => (await sent()).includes(text), `the message "${text}" to the agent`);
      };
      await send('Was siehst du?');
      assert.doesNotMatch(await sent(), /Bruch/u);
      await control.fill('Heil');
      await expectAlone({ id, text: 'Heil14 Euro' });
      const template = join(product, 'components/sorte/sorte.html');
      const whole = await readFile(template, 'utf8');
      await writeFile(template, whole.replace('preis()', 'preis().riss.tief'));
      await waitFor(async () => (await errors.count()) === 1, 'the error of the component during a trial');
      await send('Und jetzt?');
      assert.doesNotMatch(await sent(), /tief/u);
      const reset = inputs.getByRole('button', { name: 'Zurücksetzen' });
      await reset.click();
      await waitFor(async () => (await reset.count()) === 0, 'the end of the trial');
      await waitFor(async () => (await errors.count()) === 1, 'the error of the component after the trial');
      await send('Und danach?');
      assert.match(await sent(), /reading .{0,2}tief/u);
      await writeFile(template, whole);
      await expectAlone({ id, text: start });
    },
  );
}

for (const { name, files, section, sections, phoneSection, alone } of CASES) {
  test(
    `a component of the split ${name} page picked in the Explorer stands alone, with the inputs, projected content and context css of its first use`,
    { timeout: 300_000 },
    async (t) => {
      const { page, pick, expectAlone } = await openProduct(t, files);
      const filledSections = () =>
        page.locator('et-tree[aria-label="Aufbau"] .et-tree-node[aria-level="1"][aria-expanded]').count();
      await waitFor(async () => (await filledSections()) === sections.desktop, 'the sections list what the page shows');
      if (phoneSection) {
        const listed = () => page.locator(`nav[aria-label="Explorer"] [title="${phoneSection}"]`).count();
        const device = (label) => page.getByRole('radio', { name: label, exact: true });
        assert.equal(await listed(), 0, `Desktop lists no ${phoneSection}`);
        await device('Mobil').click();
        await waitFor(
          async () => (await filledSections()) === sections.phone,
          'the sections list what the phone shows',
        );
        assert.ok((await listed()) > 0, `Mobil lists ${phoneSection}`);
        await device('Desktop').click();
        await waitFor(async () => (await listed()) === 0, `Desktop lists no ${phoneSection} again`);
      }
      for (const expected of alone) {
        await pick(expected.row);
        await expectAlone(expected);
        await waitFor(
          async () => (await sectionRowsIn(page, section).count()) === 0,
          `„Aufbau“ leaves the page for ${expected.id}`,
        );
        if (shotDir) await page.screenshot({ path: join(shotDir, `alone-${name}-${expected.id}.png`) });
      }
      await page.keyboard.press('Escape');
      await waitFor(async () => (await filledSections()) === sections.desktop, 'Esc brings the sections back');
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
      async () => (await canvas().locator('[data-alone-missing]').count()) === 1,
      'the note of a component the page does not show',
      30_000,
    );
    assert.equal(await canvas().locator(SHOWN_HOST).first().innerText(), '');
    await edit('elements/regal/regal.html', '.slice(grenze)', '.slice(0)');
    await expectAlone({ ...sorte, text: 'Antigua neu14 Euro' });
    await edit('elements/regal/regal.html', '.slice(0)', '');
    await expectAlone({ ...sorte, text: 'Antigua neu14 Euro' });
    await edit(
      'components/sorte/sorte.component.ts',
      'public name',
      "protected spaeter() { void Promise.resolve().then(() => { throw new Error('Sorte lädt nicht'); }); } public name",
    );
    await edit('components/sorte/sorte.html', '<b class="name"', '<b class="name" (spaet)="spaeter()"');
    const errors = canvas().locator('[data-design-error]');
    let shown = null;
    await waitFor(
      async () => {
        await canvas().locator(`${SHOWN_HOST} .name`).first().dispatchEvent('spaet');
        shown = await errors.first().textContent({ timeout: 500 });

        return shown.endsWith('Sorte lädt nicht');
      },
      'the late error on the alone frame',
      30_000,
    );
    assert.equal(shown, 'components/sorte/sorte.component.ts: Sorte lädt nicht');
  },
);

const THROWING_SHOP = {
  ...SHOP,
  'components/sorte/sorte.component.ts': SHOP['components/sorte/sorte.component.ts'].replace(
    'public name',
    "protected spaeter() { void Promise.resolve().then(() => { throw new Error('Sorte lädt nicht'); }); } public name",
  ),
  'components/sorte/sorte.html': SHOP['components/sorte/sorte.html'].replace(
    '<b class="name"',
    '<b class="name" (spaet)="spaeter()"',
  ),
};

test(
  'a late error of a component alone stays while its files stay, also after its template was drawn in place',
  { timeout: 300_000 },
  async (t) => {
    const html = THROWING_SHOP['components/sorte/sorte.html'];
    const { product, canvas, pick, expectAlone } = await openProduct(t, THROWING_SHOP);
    const [sorte] = CASES[0].alone;
    const template = join(product, 'components/sorte/sorte.html');
    await pick(sorte.row);
    await expectAlone(sorte);
    const errorsAfterClick = () =>
      canvas().evaluate(async (shownHost) => {
        const shown = () => document.querySelectorAll('[data-design-error]').length;
        const seen = [];
        const observer = new MutationObserver(() => {
          if (seen.at(-1) !== shown()) seen.push(shown());
        });
        observer.observe(document.body, { subtree: true, childList: true });
        document.querySelector(`${shownHost} .name`).dispatchEvent(new Event('spaet'));
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        observer.disconnect();

        return seen;
      }, SHOWN_HOST);
    assert.deepEqual(await errorsAfterClick(), [1], 'a component drawn once');
    await writeFile(template, html.replace('{{ name() }}', '{{ name() }} neu'));
    await expectAlone({ ...sorte, text: 'Huila neu14 Euro' });
    await writeFile(template, html.replace('{{ name() }}', '{{ name() }} alt'));
    await expectAlone({ ...sorte, text: 'Huila alt14 Euro' });
    assert.deepEqual(await errorsAfterClick(), [1], 'a component whose template was drawn in place');
    const now = new Date();
    await utimes(template, now, now);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    assert.equal(await canvas().locator('[data-design-error]').count(), 1, 'one more event of the drawn template');
    await writeFile(template, html);
    await expectAlone(sorte);
  },
);

test(
  'a late error of a component alone never ends the measuring of its page after an edit',
  { timeout: 300_000 },
  async (t) => {
    const html = THROWING_SHOP['components/sorte/sorte.html'];
    const { product, canvas, pick, expectAlone } = await openProduct(t, THROWING_SHOP);
    const [sorte] = CASES[0].alone;
    await pick(sorte.row);
    await expectAlone(sorte);
    await canvas().evaluate((shownHost) => {
      const seen = { errors: [], measured: [], missing: 'a measured page' };
      const add = (list, value) => list.includes(value) || list.push(value);
      globalThis.lateError = seen;
      // No timer in here: it would belong to the page the observer reports, and end with it.
      new MutationObserver(() => {
        for (const site of document.querySelectorAll('[data-frame-id*="measure-"]')) {
          add(seen.measured, site.dataset.frameId);
          if (!seen.missing) continue;
          const name = document.querySelector(`${shownHost} .name`);
          const isMeasuredDrawn = !!site.querySelector('[data-design-host] .name');
          seen.missing = [!name && 'the shown drawing', !isMeasuredDrawn && 'the component on the measured page']
            .filter(Boolean)
            .join(' and ');
          if (!seen.missing) name.dispatchEvent(new Event('spaet'));
        }
        for (const error of document.querySelectorAll('[data-design-error]'))
          add(seen.errors, error.dataset.designError);
      }).observe(document.body, { subtree: true, childList: true });
    }, SHOWN_HOST);
    const seen = () => canvas().evaluate(() => globalThis.lateError);
    await writeFile(join(product, 'components/sorte/sorte.html'), html.replace('{{ name() }}', '{{ name() }} neu'));
    await waitFor(async () => !(await seen()).missing, 'the click beside a measured page', 60_000).catch(async () =>
      assert.equal((await seen()).missing, '', 'missing for the click beside a measured page'),
    );
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    const { errors, measured } = await seen();
    assert.deepEqual(errors, [drawingFrameOf('sorte')], 'only the shown drawing says it');
    assert.equal(measured.length, 1, `measured once: ${measured}`);
    assert.match(measured[0], /:desktop$/u);
  },
);

const overflowing = (files, { component, before = '', after = '' }) => ({
  ...files,
  'pages/start/page.html': files['pages/start/page.html'].replace(before, after),
  'pages/start/page.css': `${files['pages/start/page.css']} body { overflow-x: hidden; }`,
  [`components/${component}/${component}.html`]: `${files[`components/${component}/${component}.html`]}<i class="licht"></i>`,
  [`components/${component}/${component}.css`]: `${files[`components/${component}/${component}.css`]} :host { position: relative; } .licht { position: absolute; inset: 40px 0 -80px; pointer-events: none; }`,
});

const SPLIT_CASES = [
  {
    name: 'shop',
    files: overflowing(SHOP_PAGE, {
      component: 'sorte',
      before: 'data-name="Fuss"',
      after: 'data-name="Fuss" data-only="desktop"',
    }),
    oneDevice: { row: 'Fuss', device: 'desktop' },
    component: { id: 'sorte', row: 'Sorte' },
    marked: { id: 'regal', row: 'Regal' },
  },
  {
    name: 'club',
    files: overflowing(CLUB_PAGE, { component: 'spiel' }),
    oneDevice: { row: 'Leiste', device: 'phone' },
    component: { id: 'spiel', row: 'Spiel' },
    marked: { id: 'verein', row: 'Verein' },
  },
];

const fakeClaude = async (t, script) => {
  const work = await mkdtemp(join(tmpdir(), 'studio-bausteine-agent-'));
  const claude = join(work, 'claude');
  await writeFile(claude, `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(claude, 0o755);
  const turns = join(work, 'turns.log');
  const answers = join(work, 'answers.json');
  if (script) await writeFile(answers, JSON.stringify(script));
  const before = { ...process.env };
  t.after(() => {
    process.env.PATH = before.PATH;
    delete process.env.FAKE_AGENT_SCRIPT;
    delete process.env.FAKE_AGENT_PROJECT;
    delete process.env.FAKE_AGENT_TURN_LOG;
  });
  process.env.PATH = `${work}${delimiter}${before.PATH}`;
  process.env.FAKE_AGENT_PROJECT = work;
  process.env.FAKE_AGENT_TURN_LOG = turns;
  if (script) process.env.FAKE_AGENT_SCRIPT = answers;

  return { work, turns };
};

const measured = ({ canvas }) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((frames) =>
      frames.map((frame) => {
        const scroller = frame.querySelector('[data-frame-scroll]');
        const body = frame.querySelector('[data-free-body]');
        const light = [...frame.querySelectorAll('.licht')].find((element) => element.getClientRects().length);
        const box = frame.getBoundingClientRect();

        return {
          frame: frame.dataset.frameBox,
          lit: !!light,
          frameHidden: [scroller.scrollWidth - scroller.clientWidth, scroller.scrollHeight - scroller.clientHeight].map(
            (hidden) => Math.max(0, hidden),
          ),
          frameBar: scroller.offsetWidth - scroller.clientWidth,
          bodyScrolls: body
            ? [getComputedStyle(body).overflowX, getComputedStyle(body).overflowY].some((value) => value !== 'visible')
            : null,
          bodyBar: body ? body.offsetWidth - body.clientWidth : null,
          lightCut: light
            ? Math.max(
                0,
                Math.round((light.getBoundingClientRect().bottom - box.bottom) / (box.width / frame.offsetWidth)),
              )
            : null,
        };
      }),
    );

const settledFrames = async (split, ids) => {
  await waitFor(
    async () => {
      const found = await measured(split);

      return JSON.stringify(found.map(({ frame }) => frame)) === JSON.stringify(ids) && found.every(({ lit }) => lit);
    },
    ids.join(' and '),
    30_000,
  );
  await new Promise((resolve) => setTimeout(resolve, 800));

  return measured(split);
};

for (const { name, files, component, oneDevice, marked } of SPLIT_CASES) {
  test(
    `the split ${name} page whose body clips overflow-x shows no second scrollbar, on the page and with a component alone, lists its one-device section only on its device and cuts no tree label`,
    { timeout: 300_000 },
    async (t) => {
      const split = await openSplit(t, files);
      const { page, pick, shot } = split;
      const tree = page.locator('nav[aria-label="Explorer"]');
      const markOf = (row) =>
        tree
          .locator('.et-tree-node-label')
          .filter({ has: page.locator(`[title="${row}"]`) })
          .first()
          .locator('[data-only]')
          .evaluateAll((marks) => marks.map((mark) => mark.dataset.only));
      const device = (label) => tree.getByRole('radio', { name: label, exact: true });
      const [own, other] = oneDevice.device === 'desktop' ? ['Desktop', 'Mobil'] : ['Mobil', 'Desktop'];
      const oneDeviceRow = tree.locator(`[title="${oneDevice.row}"]`);
      await tree.locator(`[title="${marked.row}"]`).first().waitFor({ timeout: 60_000 });
      await device(other).click();
      await waitFor(async () => (await oneDeviceRow.count()) === 0, `${other} lists no ${oneDevice.row}`);
      await device(own).click();
      await oneDeviceRow.first().waitFor({ timeout: 10_000 });
      assert.deepEqual(await markOf(oneDevice.row), []);
      assert.deepEqual(await markOf(marked.row), []);
      await openRowsIn(page);
      const cut = await tree
        .locator('.et-tree-node-label span')
        .evaluateAll((spans) =>
          spans.filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent.trim()),
        );
      assert.deepEqual(cut, [], 'every explorer label fits the panel');
      await device('Desktop').click();

      const onPage = await settledFrames(
        split,
        BOTH.map((device) => `page:${device}`),
      );
      await shot(`body-overflow-${name}-page`);
      assert.deepEqual(
        onPage.map(({ bodyScrolls, bodyBar, frameBar }) => ({ bodyScrolls, bodyBar, frameBar })),
        BOTH.map(() => ({ bodyScrolls: false, bodyBar: 0, frameBar: 0 })),
      );

      await pick(component.row);
      const frames = [drawingFrameOf(component.id)];
      const alone = await settledFrames(split, frames);
      await shot(`body-overflow-${name}-${component.id}`);
      assert.deepEqual(
        alone,
        frames.map((frame) => ({
          frame,
          lit: true,
          frameHidden: [0, 0],
          frameBar: 0,
          bodyScrolls: false,
          bodyBar: 0,
          lightCut: 0,
        })),
      );
    },
  );
}

for (const { name, files, marked } of SPLIT_CASES.slice(0, 1)) {
  test(
    `a message sent with a section of the split ${name} page marked reaches the agent with that section's id`,
    { timeout: 300_000 },
    async (t) => {
      const { work, turns } = await fakeClaude(t);
      const { page, pick } = await openSplit(t, files);
      t.after(() => rm(work, { recursive: true, force: true }));
      await pick(marked.row);
      await page
        .getByText(/^Im Kontext:/u)
        .filter({ hasText: `Startseite › ${marked.row}` })
        .waitFor({ timeout: 30_000 });
      const wish = `Mach ${marked.row} luftiger`;
      await page.getByLabel('Nachricht an den Agent').fill(wish);
      await page.keyboard.press('Enter');
      const sent = await waitFor(
        async () => (await readFile(turns, 'utf8')).split('\n').find((line) => line.includes(wish)),
        'the turn reached the agent',
        30_000,
      );
      assert.ok(sent.includes(`(Abschnitt ${marked.id})`), sent);
    },
  );
}

const grouped = (files, { id, title, text, link }) => ({
  ...files,
  [`elements/${id}/${id}.html`]: `<div class="gruppe"><h2>${title}</h2><p>${text}</p></div><a class="link">${link}</a>`,
  [`elements/${id}/${id}.css`]:
    ':host { display: block; padding: 32px; } .gruppe { display: grid; gap: 60px; padding: 40px 0; } .link { display: block; }',
});

for (const { name, files, id, section, title, text, link } of [
  {
    name: 'shop',
    files: SHOP_PAGE,
    id: 'fuss',
    section: 'Fuss',
    title: 'Versand',
    text: 'Ab 39 Euro frei',
    link: 'Abholen',
  },
])
  test(
    `a click on the canvas beside the words of a group without a row marks its section in the tree (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot } = await openSplit(t, grouped(files, { id, title, text, link }));
      const tree = pageTreesIn(page);
      const markedRow = () => tree.locator('[role="treeitem"][aria-selected="true"]').innerText();
      const marks = (row) => waitFor(async () => (await markedRow()).trim() === row, `"${row}" is marked`, 20_000);
      const rowOf = (row) => tree.locator(`.et-tree-node-label [title="${row}"]`).first();
      const between = async () => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(800);
        const group = canvas().locator(`[data-frame-box="page:desktop"] [data-section="${id}"] .gruppe`);
        const box = await group.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(800);
      };
      await openRowsIn(page, link);
      await between();
      await marks(section);
      await rowOf(link).click();
      await marks(link);
      await between();
      await shot(`group-${name}`);
      await marks(section);
    },
  );
