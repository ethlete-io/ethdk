import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const part = (dir, id, { name, tag, html, css, source, ...rest }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, ...rest }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  [`${dir}/${id}/${id}.component.ts`]: source,
});

const PRODUCTS = [
  {
    name: 'coffee shop',
    id: 'sorte',
    row: 'Sorte',
    text: 'Huila 14 Euro geröstet',
    input: { label: 'Name', value: 'Huila' },
    color: 'rgb(180, 90, 20)',
    files: {
      'pages/start/page.html':
        '<section studio-element-regal data-section="regal" data-name="Regal" [titel]="titel"></section>',
      'pages/start/page.css': 'body { font-family: Georgia, serif; }',
      'pages/start/page.component.ts': "export class Seite { protected readonly titel = 'geröstet'; }",
      ...part('elements', 'regal', {
        name: 'Regal',
        page: 'start',
        tag: 'section',
        html: '<ul>@for (sorte of sorten; track sorte.name) { @if (sorte.mehr; as mehr) {<li studio-component-sorte [name]="sorte.name" [preis]="mehr.preis"><i>{{ titel() }}</i></li>} }</ul>',
        css: 'ul { margin: 0; padding: 0; list-style: none; } i { color: rgb(180, 90, 20); }',
        source:
          "export class Regal { public titel = input.required<string>(); protected readonly sorten: { name: string; mehr?: { preis: number } }[] = [{ name: 'Leer' }, { name: 'Huila', mehr: { preis: 14 } }]; }",
      }),
      ...part('components', 'sorte', {
        name: 'Sorte',
        tag: 'li',
        html: '<b>{{ name() }}</b> {{ preis() }} Euro <ng-content />',
        css: ':host { display: block; padding: 20px; }',
        source:
          'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); }',
      }),
    },
  },
  {
    name: 'football club',
    id: 'spiel',
    row: 'Spiel',
    text: 'Gegen Nord, um 15 Uhr',
    input: { label: 'Gast', value: 'Gegen Nord' },
    color: 'rgb(200, 30, 40)',
    files: {
      'pages/start/page.html': '<main studio-element-plan data-section="plan" data-name="Plan"></main>',
      'pages/start/page.css': 'body { font-family: Arial, sans-serif; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'plan', {
        name: 'Plan',
        page: 'start',
        tag: 'main',
        html: '@if (naechstes(); as spiel) {<article studio-component-spiel [gast]="gegner(spiel)"><i>um {{ spiel.zeit }} Uhr</i></article>}',
        css: 'i { color: rgb(200, 30, 40); }',
        source:
          "export class Plan { private readonly spiele = signal([{ gast: 'Nord', zeit: 15 }]); protected naechstes = computed(() => this.spiele()[0]); protected gegner = (spiel: { gast: string }) => `Gegen ${spiel.gast}`; }",
      }),
      ...part('components', 'spiel', {
        name: 'Spiel',
        tag: 'article',
        html: '<b>{{ gast() }}</b>, <ng-content />',
        css: ':host { display: block; padding: 16px; }',
        source: 'export class Spiel { public gast = input.required<string>(); }',
      }),
    },
  },
];

const shownIn = (canvas, attribute) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll(
      (frames, attribute) =>
        frames.map((frame) => {
          const shown = [...frame.querySelectorAll(`[${attribute}]`)].find((one) => one.getClientRects().length);
          const colored = shown?.querySelector('i');

          return {
            frame: frame.dataset.frameBox,
            text: shown?.innerText.replace(/\s+/gu, ' ').trim(),
            color: colored && getComputedStyle(colored).color,
            error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
          };
        }),
      attribute,
    );

for (const { name, id, row, text, color, input, files } of PRODUCTS) {
  test(
    `${name}: the one drawing has the values, conditions and content its place gives it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      await pick(row);
      const expected = [{ frame: `drawing-${id}-${id}:desktop`, text, color, error: null }];
      let last = null;
      await waitFor(
        async () => {
          last = await shownIn(canvas, `studio-component-${id}`);

          return JSON.stringify(last) === JSON.stringify(expected);
        },
        'the drawing',
        30_000,
      ).catch(() => assert.deepEqual(last, expected));
      const field = page.getByRole('textbox', { name: input.label, exact: true });
      await waitFor(async () => (await field.inputValue()) === input.value, 'the input has the value of the drawing');
      await shot(`own-drawing-${id}`);
    },
  );
}

const NARROW =
  '.schmal { display: none; } @media (max-width: 600px) { .schmal { display: block; } .breit { display: none; } }';

const LEFT_OUT = [
  {
    name: 'coffee shop',
    entries: ['Huila', 'Nyeri'],
    texts: ['Huila 14 Euro', 'Nyeri 17 Euro'],
    files: {
      'pages/start/page.html': '<section studio-element-regal data-section="regal" data-name="Regal"></section>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'regal', {
        name: 'Regal',
        page: 'start',
        tag: 'section',
        html: '@for (sorte of sorten; track sorte.name) { @if (sorte.mehr; as mehr) {<p studio-component-zeile [name]="sorte.name" [wert]="mehr.preis"></p>} }',
        css: '',
        source:
          "export class Regal { protected readonly sorten: { name: string; mehr?: { preis: number } }[] = [{ name: 'Leer' }, { name: 'Huila', mehr: { preis: 14 } }, { name: 'Nyeri', mehr: { preis: 17 } }]; }",
      }),
      ...part('components', 'zeile', {
        name: 'Zeile',
        tag: 'p',
        html: '<b>{{ name() }}</b> {{ wert() }} Euro',
        css: '',
        source:
          'export class Zeile { public name = input.required<string>(); public wert = input.required<number>(); }',
      }),
    },
  },
  {
    name: 'warehouse',
    entries: ['Rampe', 'Kran'],
    texts: ['Rampe frei 3', 'Kran frei 8'],
    files: {
      'pages/start/page.html': '<main studio-element-tore data-section="tore" data-name="Tore"></main>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'tore', {
        name: 'Tore',
        page: 'start',
        tag: 'main',
        html: '@for (tor of tore; track tor.ort) { @if (tor.offen) {<div studio-component-zeile [name]="tor.ort" [wert]="tor.platz"></div>} }',
        css: '',
        source:
          "export class Tore { protected readonly tore = [{ ort: 'Keller', offen: false, platz: 1 }, { ort: 'Rampe', offen: true, platz: 3 }, { ort: 'Kran', offen: true, platz: 8 }]; }",
      }),
      ...part('components', 'zeile', {
        name: 'Zeile',
        tag: 'div',
        html: '<b>{{ name() }}</b> frei {{ wert() }}',
        css: '',
        source:
          'export class Zeile { public name = input.required<string>(); public wert = input.required<number>(); }',
      }),
    },
  },
];

for (const { name, entries, texts, files } of LEFT_OUT)
  test(
    `${name}: a chosen entry is the one shown, with its values, after a row the page leaves out`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const entry = page.locator('[data-input-entry] et-select');
      const options = page.locator('et-select-option').filter({ visible: true });
      const shows = async (text) => {
        let last = null;
        await waitFor(async () => {
          last = (await shownIn(canvas, 'studio-component-zeile')).map((one) => one.text);

          return JSON.stringify(last) === JSON.stringify([text]);
        }, text).catch(() => assert.deepEqual(last, [text]));
      };
      await pick('Zeile');
      await shows(texts[0]);
      for (const at of [1, 0]) {
        await entry.click();
        await waitFor(async () => (await options.count()) > 1, 'the entries');
        t.diagnostic(JSON.stringify(await options.allInnerTexts()));
        await options.filter({ hasText: entries[at] }).click();
        await shows(texts[at]);
        await waitFor(async () => (await entry.innerText()).trim() === entries[at], `chosen: ${entries[at]}`);
      }
      await shot(`own-drawing-entry-${name.replace(' ', '-')}`);
    },
  );

const PASSED = [
  {
    name: 'concert hall',
    parts: [
      { id: 'auslastung', row: 'Auslastung', device: 'desktop' },
      { id: 'programm', row: 'Programm', device: 'phone' },
    ],
    files: {
      'pages/start/page.html':
        '<section studio-element-saal data-section="saal" data-name="Saal" [belegt]="belegt"></section>',
      'pages/start/page.css': 'body { font-family: Georgia, serif; background: rgb(250, 246, 238); }',
      'pages/start/page.component.ts': 'export class Seite { protected readonly belegt = 65; }',
      ...part('elements', 'saal', {
        name: 'Saal',
        page: 'start',
        tag: 'section',
        html: `<div class="breit"><figure studio-component-auslastung [style.--belegt]="belegt()" [style.margin-left.px]="70"></figure></div>
<div class="schmal"><ul studio-component-programm [style]="{ '--spalten': reihen.length, '--luft': '14px', marginTop: '30px' }"></ul></div>`,
        css: `:host { display: block; padding: 32px; } ${NARROW}`,
        source:
          'export class Saal { public belegt = input.required<number>(); protected readonly reihen = [1, 2, 3]; }',
      }),
      ...part('components', 'auslastung', {
        name: 'Auslastung',
        tag: 'figure',
        html: '<div class="stand"><b>besetzt</b></div><i>frei</i>',
        css: ':host { display: block; position: relative; height: 180px; margin: 0; background: rgb(225, 215, 195); --teil: calc(var(--belegt) * 1%); } .stand { position: absolute; inset: 0 auto 0 0; width: var(--teil); background: rgb(120, 30, 50); color: white; } i { position: absolute; bottom: 0; left: var(--teil); }',
        source: 'export class Auslastung {}',
      }),
      ...part('components', 'programm', {
        name: 'Programm',
        tag: 'ul',
        html: '<li>Quartett</li><li>Lesung</li><li>Chor</li>',
        css: ':host { display: grid; grid-template-columns: repeat(var(--spalten), 1fr); gap: var(--luft); margin: 0; padding: 0; list-style: none; } li { padding: 12px 4px; background: rgb(225, 215, 195); }',
        source: 'export class Programm {}',
      }),
    },
  },
  {
    name: 'warehouse',
    parts: [
      { id: 'gang', row: 'Gang', device: 'desktop' },
      { id: 'tour', row: 'Tour', device: 'phone' },
    ],
    files: {
      'pages/start/page.html': '<main studio-element-plan data-section="plan" data-name="Plan"></main>',
      'pages/start/page.css': 'body { font-family: Arial, sans-serif; background: rgb(240, 243, 246); }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'plan', {
        name: 'Plan',
        page: 'start',
        tag: 'main',
        html: `<div class="breit"><section class="eng" [style]="gang()" studio-component-gang></section></div>
<div class="schmal">@for (tour of touren; track tour.ziel) {<p style="--strecke: {{ tour.strecke }}%; margin: 24px 0" studio-component-tour [ziel]="tour.ziel"></p>}</div>`,
        css: `:host { display: block; padding: 24px; } .eng { --regal: 90px; --abstand: 26px; margin-top: 40px; } ${NARROW}`,
        source:
          "export class Plan { protected readonly gang = () => ({ '--höhe': '110px', paddingTop: '20px', marginLeft: '50px' }); protected readonly touren = [{ ziel: 'Kiel', strecke: 58 }]; }",
      }),
      ...part('components', 'gang', {
        name: 'Gang',
        tag: 'section',
        html: '<b>A1</b><b>A2</b><b>A3</b>',
        css: ':host { --höhe: 20px; display: flex; gap: var(--abstand); padding: 20px; background: rgb(205, 215, 225); } b { width: var(--regal); height: var(--höhe); background: rgb(30, 60, 90); color: white; }',
        source: 'export class Gang {}',
      }),
      ...part('components', 'tour', {
        name: 'Tour',
        tag: 'p',
        html: '<b>{{ ziel() }}</b><i>unterwegs</i>',
        css: ':host { display: block; position: relative; height: 70px; background: rgb(205, 215, 225); } b { display: block; width: var(--strecke); background: rgb(30, 60, 90); color: white; } i { position: absolute; left: var(--strecke); bottom: 0; }',
        source: 'export class Tour { public ziel = input.required<string>(); }',
      }),
    },
  },
];

const DEVICES = { desktop: 'Desktop', phone: 'Mobil' };

const chosenIn = async (page) => {
  const names = await page.getByRole('radio', { checked: true }).allInnerTexts();

  return names.map((name) => name.trim()).filter((name) => Object.values(DEVICES).includes(name));
};

/** The size of the use of `id` in the frame at `index`, and the box of each element and text in it. */
const layoutOf = (canvas, { id, index }) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll(
      (frames, { id, index }) => {
        const use = [...(frames[index]?.querySelectorAll(`[studio-component-${id}]`) ?? [])].find(
          (one) => one.getClientRects().length && getComputedStyle(one).visibility === 'visible',
        );
        if (!use) return null;
        const outer = use.getBoundingClientRect();
        const scale = outer.width / use.offsetWidth;
        const boxOf = (one) => {
          const range = document.createRange();
          range.selectNodeContents(one);

          return [one.getBoundingClientRect(), range.getBoundingClientRect()].flatMap((box) =>
            [box.left - outer.left, box.top - outer.top, box.width, box.height].map((px) => Math.round(px / scale)),
          );
        };

        return {
          frame: frames[index].dataset.frameBox,
          boxes: [use, ...use.querySelectorAll('*')].map((one) => [one.localName, ...boxOf(one)].join(' ')),
        };
      },
      { id, index },
    );

for (const { name, parts, files } of PASSED)
  test(
    `${name}: a component alone has the boxes and texts of its use, which passes it custom properties`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const onPage = {};
      for (const { id, device } of parts)
        await waitFor(
          async () => (onPage[id] = await layoutOf(canvas, { id, index: device === 'phone' ? 1 : 0 })),
          `${id} on the page`,
        );
      await shot(`passed-${name.replace(' ', '-')}-page`);
      const alone = {};
      const wanted = {};
      for (const { id, row, device } of parts) {
        await pick(row);
        const expected = { frame: `drawing-${id}-${id}:desktop`, chosen: [DEVICES[device]], boxes: onPage[id].boxes };
        let last = null;
        await waitFor(
          async () => {
            const drawn = await layoutOf(canvas, { id, index: 0 });
            last = drawn && { frame: drawn.frame, chosen: await chosenIn(page), boxes: drawn.boxes };

            return JSON.stringify(last) === JSON.stringify(expected);
          },
          `${id} alone`,
          20_000,
        ).catch(() => undefined);
        await shot(`passed-${name.replace(' ', '-')}-${id}`);
        alone[id] = last;
        wanted[id] = expected;
      }
      assert.deepEqual(alone, wanted);
    },
  );

const ASKED = [
  {
    name: 'museum',
    id: 'raum',
    row: 'Raum',
    files: {
      'pages/start/page.html': '<section studio-element-haus data-section="haus" data-name="Haus"></section>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'haus', {
        name: 'Haus',
        page: 'start',
        tag: 'section',
        html: '<div class="flex h-80"><article studio-component-raum [attr.data-offen]="offen" data-ort="oben" class="w-96"></article></div>',
        css: '',
        source: "export class Haus { protected readonly offen = 'ja'; }",
      }),
      ...part('components', 'raum', {
        name: 'Raum',
        tag: 'article',
        html: '<div class="absolute inset-0 bg-[rgb(200,220,210)] opacity-20 group-data-[offen=ja]:opacity-100"></div><b class="invisible absolute bottom-4 left-4 group-data-[offen=ja]:visible">Saal 3</b>',
        css: '',
        source:
          "@Component({ host: { class: 'group relative overflow-hidden data-[offen=ja]:rounded-3xl' } }) export class Raum {}",
      }),
    },
  },
  {
    name: 'garage',
    id: 'auftrag',
    row: 'Auftrag',
    files: {
      'pages/start/page.html': '<main studio-element-tafel data-section="tafel" data-name="Tafel"></main>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'tafel', {
        name: 'Tafel',
        page: 'start',
        tag: 'main',
        html: '<ul class="grid h-60 grid-cols-2">@for (one of auftraege; track one.nr) {<li studio-component-auftrag [nr]="one.nr" [class.ist-eilig]="one.eilig"></li>}</ul>',
        css: '',
        source:
          'export class Tafel { protected readonly auftraege = [{ nr: 7, eilig: true }, { nr: 8, eilig: false }]; }',
      }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'li',
        html: '<div class="flex-1 bg-[rgb(90,90,100)]"></div><b class="text-sm group-[.ist-eilig]:text-3xl">{{ nr() }}</b>',
        css: '',
        source:
          "@Component({ host: { class: 'group flex flex-col p-4 [&.ist-eilig]:bg-[rgb(240,190,60)]' } }) export class Auftrag { public nr = input.required<number>(); }",
      }),
    },
  },
];

const LOOK = ['opacity', 'visibility', 'fontSize', 'backgroundColor', 'borderTopLeftRadius'];

const lookOf = (canvas, id) =>
  canvas()
    .locator('[data-frame-box]')
    .first()
    .evaluate(
      (frame, { id, names }) => {
        const use = frame.querySelector(`[studio-component-${id}]`);

        return (
          use && {
            size: [use.offsetWidth, use.offsetHeight],
            looks: [use, ...use.querySelectorAll('*')].map((one) => names.map((name) => getComputedStyle(one)[name])),
          }
        );
      },
      { id, names: LOOK },
    );

for (const { name, id, row, files } of ASKED)
  test(
    `${name}: a component alone has the look its utilities take from a state on its tag, and the height only the page gives it`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
      const whole = await waitFor(() => lookOf(canvas, id), `${id} on the page`);
      await pick(row);
      await waitFor(
        () => canvas().locator(`[data-frame-box^="drawing-${id}-"] [studio-component-${id}]`).count(),
        `${id} alone`,
        30_000,
      );
      let alone = null;
      await waitFor(
        async () => {
          alone = await lookOf(canvas, id);

          return JSON.stringify(alone) === JSON.stringify(whole);
        },
        'the look of the page',
        10_000,
      ).catch(() => undefined);
      await shot(`asked-${id}`);
      assert.deepEqual(alone, whole);
    },
  );

const PICTURE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Cpath fill='%23fff' d='M0 0h40v80H0z'/%3E%3Cpath fill='%23115' d='M40 0h40v80H40z'/%3E%3C/svg%3E")`;
const BARE = ':host { display: block; padding: 10px; }';

const groundProductOf = ({ name, page, uses, css, device }) => ({
  name,
  uses,
  files: {
    'pages/start/page.html': '<main studio-element-flaeche data-section="flaeche" data-name="Fläche"></main>',
    'pages/start/page.css': page,
    'pages/start/page.component.ts': 'export class Seite {}',
    ...part('elements', 'flaeche', {
      name: 'Fläche',
      page: 'start',
      tag: 'main',
      html: uses
        .map(
          ({ around, id, tag = 'div' }) =>
            `<div data-only="${device}">${around(`<${tag} studio-component-${id}></${tag}>`)}</div>`,
        )
        .join(''),
      css,
      source: 'export class Flaeche {}',
    }),
    ...Object.assign(
      {},
      ...uses.map(({ id, row, tag = 'div', own = BARE }) =>
        part('components', id, {
          name: row,
          tag,
          html: `<b>${row} heute</b>`,
          css: own,
          source: `export class ${row} {}`,
        }),
      ),
    ),
  },
});

/** `ground` is the one colour around the component alone; without it any even colour its text reads on. */
const ON_GROUNDS = [
  {
    name: 'repair shop',
    page: 'body { background: rgb(20, 24, 32); color: rgb(245, 245, 245); font-family: Arial, sans-serif; }',
    css: `.leiste { margin: 40px; padding: 8px; display: flex; border: 3px solid rgb(250, 200, 0); border-radius: 28px; background: rgb(255 255 255 / 20%); box-shadow: 0 0 20px red; backdrop-filter: blur(6px); }
      .buehne { position: relative; padding: 60px; } .buehne img { position: absolute; inset: 0; width: 100%; height: 100%; } .buehne div { position: relative; }`,
    uses: [
      {
        id: 'termin',
        row: 'Termin',
        around: (use) => `<div class="leiste">${use}<p>Nachbar</p></div>`,
        ground: [67, 70, 77],
      },
      { id: 'hinweis', row: 'Hinweis', around: (use) => use, ground: [20, 24, 32] },
      {
        id: 'angebot',
        row: 'Angebot',
        around: (use) => `<div class="buehne"><img alt="" src="${PICTURE.slice(5, -2)}">${use}</div>`,
      },
      {
        id: 'marke',
        row: 'Marke',
        around: (use) => `<div class="leiste">${use}</div>`,
        own: ':host { display: block; padding: 10px; background: rgb(0, 90, 60); border-radius: 12px; }',
        ground: [67, 70, 77],
      },
    ],
  },
  {
    name: 'choir',
    page: 'body { background: rgb(250, 244, 230); color: rgb(60, 20, 20); font-family: Georgia, serif; }',
    css: `ul { margin: 20px 10px; padding: 12px; list-style: none; border-radius: 40px 0; outline: 4px dashed rgb(0, 0, 200); background: rgb(200, 220, 200); }
      figure { margin: 0; padding: 50px 20px; background: ${PICTURE}; color: rgb(255, 255, 255); }`,
    uses: [
      { id: 'probe', row: 'Probe', tag: 'li', around: (use) => `<ul>${use}</ul>`, ground: [200, 220, 200] },
      { id: 'ort', row: 'Ort', tag: 'p', around: (use) => use, ground: [250, 244, 230] },
      { id: 'konzert', row: 'Konzert', around: (use) => `<figure>${use}</figure>` },
      {
        id: 'spende',
        row: 'Spende',
        tag: 'li',
        around: (use) => `<ul>${use}</ul>`,
        own: ':host { display: block; padding: 14px; background: rgb(120, 0, 40); color: rgb(255, 255, 255); }',
        ground: [200, 220, 200],
      },
    ],
  },
];

const luminanceOf = (rgb) =>
  rgb
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, at) => sum + value * [0.2126, 0.7152, 0.0722][at], 0);

const contrastOf = (a, b) => {
  const [dark, light] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => x - y);

  return (light + 0.05) / (dark + 0.05);
};

/** The colours in the margin around the use of `id` alone, and the colour of its text. */
const groundAlone = async ({ canvas, page }, id) => {
  const box = canvas().locator(`[data-frame-box^="drawing-${id}-"]`).first();
  const use = box.locator(`[studio-component-${id}]:visible`).first();
  if (!(await use.count())) return null;
  const [frame, inner] = [await box.boundingBox(), await use.boundingBox()];
  if (!frame || !inner) return null;
  const ink = (await use.evaluate((one) => getComputedStyle(one).color)).match(/\d+/gu).slice(0, 3).map(Number);
  const { width, height, data } = PNG.sync.read(await page.screenshot({ clip: frame }));
  const colors = new Map();
  for (let y = 3; y < height - 3; y++)
    for (let x = 3; x < width - 3; x++) {
      const [atX, atY] = [x + frame.x, y + frame.y];
      const isInUse =
        atX > inner.x - 3 && atX < inner.x + inner.width + 3 && atY > inner.y - 3 && atY < inner.y + inner.height + 3;
      if (isInUse) continue;
      const rgb = [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
      colors.set(rgb.join(), rgb);
    }

  return {
    ink,
    colors: [...colors.values()],
    isWhole: inner.x > frame.x && inner.x + inner.width < frame.x + frame.width,
  };
};

const isNear = (a, b) => a.every((value, at) => Math.abs(value - b[at]) <= 2);

for (const device of ['desktop', 'phone'])
  for (const product of ON_GROUNDS) {
    const { name, uses, files } = groundProductOf({ ...product, device });
    test(
      `${name}: a ${device} component alone stands whole on one even ground, without a piece of what surrounds it`,
      { timeout: 300_000 },
      async (t) => {
        const studio = await openProduct(t, files);
        const wrong = [];
        for (const { id, row, ground } of uses) {
          await studio.pick(row);
          let last = null;
          const isGood = () =>
            !!last?.isWhole &&
            last.colors.length > 0 &&
            last.colors.every((one) => isNear(one, ground ?? last.colors[0])) &&
            contrastOf(last.ink, last.colors[0]) >= (ground ? 1 : 4.4);
          await waitFor(
            async () => {
              last = await groundAlone(studio, id);

              return isGood();
            },
            `${id} on its ground`,
            15_000,
          ).catch(() => undefined);
          await studio.shot(`alone-ground-${name.replace(' ', '-')}-${id}-${device}`);
          if (!isGood())
            wrong.push({
              id,
              device,
              ink: last?.ink,
              isWhole: last?.isWhole,
              colors: last?.colors.slice(0, 6),
            });
        }
        assert.deepEqual(wrong, []);
      },
    );
  }
