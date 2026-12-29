import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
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
