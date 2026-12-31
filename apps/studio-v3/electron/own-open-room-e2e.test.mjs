import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: {
    part: 'Sorte',
    files: {
      ...SHOP,
      'elements/regal/regal.css': `${SHOP['elements/regal/regal.css']} ul { width: 220px; }`,
      'components/sorte/sorte.html':
        '<b>{{ name() }}</b>@if (knapp()) {<button etToggletip="Nur noch wenige Tüten, die nächste Röstung kommt erst am Freitag" [etToggletipOpen]="true">Fast weg</button>} @else {<button etToggletip="Frisch" [etToggletipOpen]="true">{{ preis() }} Euro</button>}',
      'components/sorte/sorte.css': `${SHOP['components/sorte/sorte.css']} button:hover { background: rgb(255, 236, 170); }`,
      'components/sorte/sorte.component.ts':
        'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); public knapp = input(false); }',
    },
  },
  club: {
    part: 'Spiel',
    files: {
      ...CLUB,
      'components/spiel/spiel.html':
        '<b>Gegen {{ gast() }}</b>@if (heim()) {<button etToggletip="Anpfiff um 18 Uhr auf dem Platz hinter der Halle, Einlass ab 17 Uhr" [etToggletipOpen]="true" placement="bottom">Heimspiel</button>} @else {<button etToggletip="Abfahrt am Vereinsheim" [etToggletipOpen]="true">Auswärts</button>}',
    },
  },
};

const readIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].flatMap((frame) => {
    const table = [...frame.querySelectorAll('[data-design-host]:not([inert]) [data-use-table]')].findLast((one) =>
      one.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    );
    if (!table) return [];
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const seen = (root, query) => [...root.querySelectorAll(query)].filter((one) => one.checkVisibility());
    const boxOf = (one) => {
      const { left, top, right, bottom } = one.getBoundingClientRect();

      return { text: one.textContent.trim().slice(0, 30), left, top, right, bottom };
    };
    const drawing = table.closest('[data-drawing]');
    const uses = seen(drawing, '[data-use-cell] > [data-use]').map(boxOf);
    const panes = seen(frame, '[data-design-host]:not([inert]) .et-overlay-runtime-pane').map(boxOf);
    const names = seen(drawing, 'th, [data-use-cell-title], [data-use-title]').map(boxOf);
    const isOver = (one, other) =>
      Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
      Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;
    const ownOf = (pane) =>
      uses.toSorted((a, b) => {
        const farFrom = (use) =>
          Math.hypot(pane.left + pane.right - use.left - use.right, pane.top + pane.bottom - use.top - use.bottom);

        return farFrom(a) - farFrom(b);
      })[0];
    const edge = frame.getBoundingClientRect();

    return [
      {
        frame: frame.dataset.frameBox,
        uses: uses.length,
        panes: panes.length,
        covered: panes.flatMap((pane) =>
          [...names, ...uses.filter((use) => use !== ownOf(pane)), ...panes.filter((other) => other !== pane)]
            .filter((one) => one.text && isOver(pane, one))
            .map((one) => `${pane.text} | ${one.text}`),
        ),
        cut: panes.filter((pane) => pane.top < edge.top - 1 || pane.bottom > edge.bottom + 1).map(({ text }) => text),
        steps: table.hasAttribute('data-use-stacked')
          ? []
          : seen(table, '[data-use-line]').map((line) => {
              const tops = seen(line, '[data-use]').map((use) => use.getBoundingClientRect().top / scale);

              return Math.round(Math.max(...tops) - Math.min(...tops));
            }),
      },
    ];
  });

for (const [name, { part, files }] of Object.entries(PRODUCTS))
  test(
    `${name}: what is open in a value table of an own component covers no name and no other use`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const read = () =>
        canvas()
          .evaluate(readIn)
          .catch(() => []);
      await pick(part);
      await waitFor(
        async () => {
          const frames = await read();

          return frames.length > 0 && frames.every(({ uses, panes }) => uses > 1 && panes === uses);
        },
        'the table with what is open in it',
        60_000,
      ).catch(() => undefined);
      await page.waitForTimeout(3000);
      await shot(`own-hints-${name}`);
      const frames = await read();
      assert.ok(frames.length);
      for (const { frame, uses, panes, covered, cut, steps } of frames) {
        assert.ok(uses > 1 && panes === uses, `${frame}: ${panes} open at ${uses} uses`);
        assert.deepEqual({ covered, cut, steps }, { covered: [], cut: [], steps: steps.map(() => 0) }, frame);
      }
    },
  );
