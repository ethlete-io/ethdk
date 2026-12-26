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

          return {
            frame: frame.dataset.frameBox,
            text: shown?.innerText.replace(/\s+/gu, ' ').trim(),
            color: shown && getComputedStyle(shown.querySelector('i')).color,
            error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
          };
        }),
      attribute,
    );

for (const { name, id, row, text, color, files } of PRODUCTS) {
  test(
    `${name}: the one drawing has the values, conditions and content its place gives it`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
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
      await shot(`own-drawing-${id}`);
    },
  );
}
