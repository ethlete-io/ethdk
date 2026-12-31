import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  shop: {
    part: 'Sorte',
    file: 'components/sorte/sorte',
    fixed: {
      html: '<b>{{ name() }}</b><button etToggletip="Frisch" [etToggletipOpen]="true">{{ preis() }} Euro</button>',
      'component.ts':
        'export class Sorte { public name = input.required<string>(); public preis = input.required<number>(); }',
    },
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
    file: 'components/spiel/spiel',
    fixed: {
      html: '<b>Gegen {{ gast() }}</b><button etToggletip="Abfahrt am Vereinsheim" [etToggletipOpen]="true">Auswärts</button>',
      'component.ts':
        'export class Spiel { public gast = input.required<string>(); public heim = input.required<string>(); }',
    },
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

/** Holds the animation frames of the canvas from the moment a value table keeps its old picture under a redraw. */
const holdNextRedraw = () => {
  const ask = window.requestAnimationFrame;
  const held = [];
  const observer = new MutationObserver(() => {
    if (window.isRedrawHeld) return;
    window.isRedrawHeld = [...document.querySelectorAll('[data-design-host]:not([inert])')].some(
      (host) => host.style.opacity === '0' && host.querySelector('[data-use-table]'),
    );
    if (window.isRedrawHeld) window.requestAnimationFrame = (callback) => held.push(callback);
  });
  observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ['style'] });
  window.releaseRedraw = () => {
    observer.disconnect();
    window.requestAnimationFrame = ask;
    for (const callback of held) ask(callback);
  };
};

for (const [name, { part, files, file, fixed }] of Object.entries(PRODUCTS))
  test(
    `${name}: a value table that goes in the middle of its redraw leaves no page behind`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, product, errors, shot } = await openProduct(t, files);
      const tables = () =>
        canvas()
          .locator('[data-design-host]:not([inert]) [data-use-table]')
          .count()
          .catch(() => -1);
      const write = (ending, text) => writeFile(join(product, `${file}.${ending}`), text);
      await pick(part);
      await waitFor(async () => (await tables()) > 0, 'the value table', 60_000);
      await page.waitForTimeout(3000);
      errors.length = 0;
      await canvas().evaluate(holdNextRedraw);
      await write('html', fixed.html);
      await waitFor(() => canvas().evaluate(() => window.isRedrawHeld), 'the table in its redraw', 30_000);
      await write('component.ts', fixed['component.ts']);
      await waitFor(async () => (await tables()) === 0, 'the drawing without a table', 30_000);
      await canvas().evaluate(() => window.releaseRedraw());
      await page.waitForTimeout(3000);
      await write('component.ts', files[`${file}.component.ts`]);
      await write('html', files[`${file}.html`]);
      await waitFor(async () => (await tables()) > 0, 'the table again', 30_000);
      await page.waitForTimeout(3000);
      await shot(`own-table-again-${name}`);
      assert.deepEqual([...new Set(errors.flatMap((text) => text.match(/NG0\d+/u) ?? []))], []);
    },
  );

/** What stands on the canvas once a redraw of the value table with `added` in it is over; null before that. */
const redrawnIn = (added) => {
  const seen = [...document.querySelectorAll('[data-frame-box]')].filter((one) => one.checkVisibility());
  const hasErrorText = seen.some((frame) => /Wegen eines Fehlers wird hier nichts gezeichnet/u.test(frame.innerText));
  const hasTable = seen.some((frame) =>
    [...frame.querySelectorAll('[data-design-host]:not([inert]) [data-use-table]')].some((table) => {
      const inState = [...table.querySelectorAll('[data-studio-force]')];

      return (
        table.textContent.includes(added) &&
        table.checkVisibility({ opacityProperty: true }) &&
        inState.length > 0 &&
        inState.every((one) => one.dataset.studioForced === one.dataset.studioForce)
      );
    }),
  );

  return hasErrorText || hasTable ? { hasTable, hasErrorText } : null;
};

for (const [name, { part, files, file }] of Object.entries(PRODUCTS))
  test(
    `${name}: a value table with something open in it stands there again after each redraw`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, product, shot } = await openProduct(t, files);
      const redrawn = (added) =>
        waitFor(
          () =>
            canvas()
              .evaluate(redrawnIn, added)
              .catch(() => null),
          `the redraw with "${added}"`,
          60_000,
        );
      await pick(part);
      assert.deepEqual(await redrawn(''), { hasTable: true, hasErrorText: false });
      for (const added of ['eins', 'zwei', 'drei']) {
        await writeFile(join(product, `${file}.html`), `${files[`${file}.html`]}<i>${added}</i>`);
        const shown = await redrawn(added);
        await shot(`own-table-redrawn-${name}`);
        assert.deepEqual(shown, { hasTable: true, hasErrorText: false }, added);
      }
    },
  );

/** Counts the painted frames in which a value table with `added` in it is seen, and those of them without all its states. */
const countPainted = (added) => {
  const box = document.createElement('div');
  box.style.cssText = 'position: fixed; left: -9px; top: 0; width: 1px; height: 1px';
  document.documentElement.append(box);
  const painted = { seen: 0, bare: 0 };
  // Order: the sizes are told after all animation frames and right before the paint, so this reads what is painted.
  const observer = new ResizeObserver(() => {
    const tables = [...document.querySelectorAll('[data-frame-box] [data-use-table]')].filter(
      (table) => table.textContent.includes(added) && table.checkVisibility({ opacityProperty: true }),
    );
    if (!tables.length) return;
    painted.seen++;
    const inState = tables.flatMap((table) => [...table.querySelectorAll('[data-studio-force]')]);
    if (!inState.length || inState.some((one) => one.dataset.studioForced !== one.dataset.studioForce)) painted.bare++;
  });
  observer.observe(box);
  const next = () => {
    box.style.width = box.style.width === '1px' ? '2px' : '1px';
    window.paintedFrame = requestAnimationFrame(next);
  };
  next();
  window.takePainted = () => {
    cancelAnimationFrame(window.paintedFrame);
    observer.disconnect();
    box.remove();

    return painted;
  };
};

for (const [name, { part, files, file }] of Object.entries(PRODUCTS))
  test(
    `${name}: a redrawn value table with something open in it is seen only in its states`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, product, shot } = await openProduct(t, files);
      const stands = (added) =>
        waitFor(
          () =>
            canvas()
              .evaluate(redrawnIn, added)
              .catch(() => null),
          `the redraw with "${added}"`,
          60_000,
        );
      await pick(part);
      await stands('');
      for (const added of ['eins', 'zwei', 'drei']) {
        await canvas().evaluate(countPainted, added);
        await writeFile(join(product, `${file}.html`), `${files[`${file}.html`]}<i>${added}</i>`);
        await stands(added);
        await page.waitForTimeout(500);
        const { seen, bare } = await canvas().evaluate(() => window.takePainted());
        assert.ok(seen > 0, added);
        assert.equal(bare, 0, `${added}: ${bare} of ${seen} painted frames without the states`);
      }
      await shot(`own-table-seen-${name}`);
    },
  );

const FRESH = {
  shop: {
    part: 'Termin',
    files: {
      ...SHOP,
      'elements/regal/regal.html':
        '<h2>Termine</h2><p studio-component-termin tag="Montag"></p><p studio-component-termin tag="Freitag" [voll]="true"></p>',
      'components/termin/termin.json': JSON.stringify({ name: 'Termin', tag: 'p' }),
      'components/termin/termin.html':
        '<span>{{ tag() }}</span>@if (voll()) {<em>ausgebucht</em>}<button type="button" etToggletip="Der Meister kommt zu dir, misst aus und nimmt die alten Möbel auf Wunsch gleich mit" [etToggletipOpen]="true" placement="top">Ablauf</button>',
      'components/termin/termin.css':
        ':host { display: flex; justify-content: space-between; align-items: center; margin: 110px 0 0; padding: 18px; border-bottom: 2px solid rgb(122, 74, 33); font-size: 22px; }',
      'components/termin/termin.component.ts':
        'export class Termin { public tag = input.required<string>(); public voll = input(false); }',
    },
  },
  club: {
    part: 'Gleis',
    files: {
      ...CLUB,
      'elements/spieltag/spieltag.html':
        '<h1>Gleise</h1><div studio-component-gleis [nummer]="4" [gesperrt]="true"></div><div studio-component-gleis [nummer]="11"></div>',
      'components/gleis/gleis.json': JSON.stringify({ name: 'Gleis', tag: 'div' }),
      'components/gleis/gleis.html':
        '<b>Gleis {{ nummer() }}</b><button type="button" [etToggletip]="gesperrt() ? \'Gesperrt bis 18 Uhr, der Kran steht im Weg\' : \'Frei\'" [etToggletipOpen]="true" placement="right">Hinweis</button>',
      'components/gleis/gleis.css':
        ':host { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; padding: 14px; background: rgb(225, 232, 240); font-size: 18px; }',
      'components/gleis/gleis.component.ts':
        'export class Gleis { public nummer = input.required<number>(); public gesperrt = input(false); }',
    },
  },
};

const roomsIn = (attribute) =>
  [...document.querySelectorAll('[data-frame-box]')].flatMap((frame) => {
    const seen = (query) => [...frame.querySelectorAll(query)].filter((one) => one.checkVisibility());
    const uses = seen(`[data-design-host]:not([inert]) [${attribute}]`);
    if (!uses.length || seen('[data-design-host]:not([inert]) [data-use-table]').length) return [];
    const panes = seen('[data-design-host]:not([inert]) .et-overlay-runtime-pane');
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const edge = frame.getBoundingClientRect();
    const boxes = [...uses, ...panes].map((one) => one.getBoundingClientRect());
    const least = (side) => Math.min(...boxes.map((box) => Math.abs(box[side] - edge[side]))) / scale;

    return [
      {
        frame: frame.dataset.frameBox,
        panes: panes.length,
        cut: boxes.some(
          (box) =>
            box.top < edge.top - 1 ||
            box.bottom > edge.bottom + 1 ||
            box.left < edge.left - 1 ||
            box.right > edge.right + 1,
        ),
        ground: ['top', 'right', 'bottom', 'left'].map((side) => Math.round(least(side))),
      },
    ];
  });

for (const [name, { part, files }] of Object.entries(FRESH))
  test(`${name}: the frame of one use fits the component and what is open at it`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    const read = () =>
      canvas()
        .evaluate(roomsIn, `studio-component-${part.toLowerCase()}`)
        .catch(() => []);
    await pick(part);
    await waitFor(
      async () => {
        const frames = await read();

        return frames.length > 0 && frames.every(({ panes }) => panes === 1);
      },
      'the frame of one use with what is open at it',
      60_000,
    ).catch(() => undefined);
    await page.waitForTimeout(3000);
    await shot(`own-hint-alone-${name}`);
    const frames = await read();
    assert.ok(frames.length);
    for (const { frame, panes, cut, ground } of frames) {
      assert.equal(panes, 1, frame);
      assert.equal(cut, false, frame);
      for (const side of ground) assert.ok(side >= 23 && side <= 26, `${frame}: ${ground}`);
    }
  });

const SPACED = {
  shop: FRESH.shop,
  club: {
    part: 'Platz',
    files: {
      ...CLUB,
      'elements/spieltag/spieltag.html':
        '<h1>Plätze</h1><section studio-component-platz name="Halle Nord"></section><section studio-component-platz name="Rasen" [frei]="true"></section>',
      'components/platz/platz.json': JSON.stringify({ name: 'Platz', tag: 'section' }),
      'components/platz/platz.html':
        '<h3>{{ name() }}</h3>@if (frei()) {<em>frei</em>}<button type="button" etToggletip="Umkleide 3, der Schlüssel hängt beim Platzwart" [etToggletipOpen]="true" placement="bottom">Anfahrt</button>',
      'components/platz/platz.css':
        ':host { display: block; margin: 0 0 130px; background: rgb(225, 232, 240); } h3 { margin: 30px 0 6px; } button:hover { background: rgb(255, 236, 170); }',
      'components/platz/platz.component.ts':
        'export class Platz { public name = input.required<string>(); public frei = input(false); }',
    },
  },
};

const gapsIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].flatMap((frame) => {
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const boxesOf = (query) =>
      [...frame.querySelectorAll(`[data-design-host]:not([inert]) ${query}`)]
        .filter((one) => one.checkVisibility())
        .map((one) => one.getBoundingClientRect());
    const titles = boxesOf('[data-use-stacked] [data-use-cell-title]');
    const panes = boxesOf('.et-overlay-runtime-pane');
    const uses = boxesOf('[data-use-cell] > [data-use]');

    return titles.length && panes.length === titles.length
      ? titles.map((title, at) => {
          const row = [uses[at], panes[at]];
          const next = titles[at + 1];

          return {
            above: Math.round((Math.min(...row.map(({ top }) => top)) - title.bottom) / scale),
            below: next ? Math.round((next.top - Math.max(...row.map(({ bottom }) => bottom))) / scale) : null,
          };
        })
      : [];
  });

for (const [name, { part, files }] of Object.entries(SPACED))
  test(
    `${name}: a row has the room of what is open in it and the usual gap, and keeps it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const read = () =>
        canvas()
          .evaluate(gapsIn)
          .catch(() => []);
      await pick(part);
      await waitFor(async () => (await read()).length > 1, 'the table with what is open in it', 60_000);
      await page.waitForTimeout(3000);
      await shot(`own-hint-gaps-${name}`);
      const seen = [];
      for (let at = 0; at < 12; at += 1) {
        seen.push(await read());
        await page.waitForTimeout(70);
      }
      assert.deepEqual(seen, Array(seen.length).fill(seen[0]));
      const side = name === 'shop' ? 'above' : 'below';
      const usual = name === 'shop' ? 8 : 24;
      const gaps = seen[0].map((row) => row[side]).filter((gap) => gap !== null);
      for (const gap of gaps) assert.ok(Math.abs(gap - usual) <= 2, JSON.stringify(seen[0]));
    },
  );

const NESTED = {
  shop: {
    part: 'Ware',
    inner: 'Als Brief',
    sdkRow: 'Menu',
    files: {
      ...SHOP,
      'elements/regal/regal.html':
        '<h2>Regal</h2><p studio-component-ware titel="Huila"></p><p studio-component-ware titel="Nyeri" [neu]="true"></p>',
      'components/ware/ware.json': JSON.stringify({ name: 'Ware', tag: 'p' }),
      'components/ware/ware.html':
        '<b>{{ titel() }}</b>@if (neu()) {<em>neu</em>}<span etMenu [open]="true"><button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Merken</button><div etMenu [open]="true"><button et-menu-item etMenuTrigger type="button">Teilen</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Als Brief</button><button et-menu-item type="button">Als Karte</button></et-menu></ng-template></div></et-menu></ng-template></span>',
      'components/ware/ware.css':
        ':host { display: flex; gap: 40px; align-items: center; margin: 0 0 120px; padding: 18px; font-size: 22px; }',
      'components/ware/ware.component.ts':
        'export class Ware { public titel = input.required<string>(); public neu = input(false); }',
    },
  },
  club: {
    part: 'Tor',
    inner: 'Nur mit Ausweis',
    files: {
      ...CLUB,
      'elements/spieltag/spieltag.html':
        '<h1>Tore</h1><div studio-component-tor [nummer]="4" [zu]="true"></div><div studio-component-tor [nummer]="11"></div>',
      'components/tor/tor.json': JSON.stringify({ name: 'Tor', tag: 'div' }),
      'components/tor/tor.html':
        '<b>Tor {{ nummer() }}</b>@if (zu()) {<em>zu</em>}<button type="button" [etToggletip]="mehr" etToggletipAriaLabel="Einlass" [etToggletipOpen]="true" placement="bottom">Einlass</button><ng-template #mehr><p>Ab 17 Uhr <button type="button" etToggletip="Nur mit Ausweis" [etToggletipOpen]="true" placement="right">Wer</button></p></ng-template>',
      'components/tor/tor.css':
        ':host { display: flex; gap: 12px; align-items: center; margin-bottom: 90px; padding: 14px; background: rgb(225, 232, 240); font-size: 18px; }',
      'components/tor/tor.component.ts':
        'export class Tor { public nummer = input.required<number>(); public zu = input(false); }',
    },
  },
};

const FLOATING = {
  shop: {
    part: 'Beutel',
    files: {
      ...SHOP,
      'elements/regal/regal.html':
        '<h2>Beutel</h2><article studio-component-beutel name="Hausmischung"></article><div style="clear: both; height: 260px"></div><article studio-component-beutel name="Espresso" [neu]="true"></article><div style="clear: both; height: 260px"></div>',
      'components/beutel/beutel.json': JSON.stringify({ name: 'Beutel', tag: 'article' }),
      'components/beutel/beutel.html':
        '<div data-tall>Bild</div><b>{{ name() }}</b>@if (neu()) {<em>neu</em>}<button type="button" etToggletip="Frisch" [etToggletipOpen]="true" placement="bottom">Info</button>',
      'components/beutel/beutel.css':
        ':host { display: block; font-size: 20px; background: rgb(240, 226, 200); } [data-tall] { float: left; width: 160px; height: 240px; margin-right: 16px; background: rgb(122, 74, 33); color: white; } button:hover { background: rgb(255, 236, 170); }',
      'components/beutel/beutel.component.ts':
        'export class Beutel { public name = input.required<string>(); public neu = input(false); }',
    },
  },
  club: {
    part: 'Kader',
    files: {
      ...CLUB,
      'elements/spieltag/spieltag.html':
        '<h1>Kader</h1><div studio-component-kader rolle="Torwart"></div><div style="clear: both; height: 300px"></div><div studio-component-kader rolle="Sturm" [verletzt]="true"></div><div style="clear: both; height: 300px"></div>',
      'components/kader/kader.json': JSON.stringify({ name: 'Kader', tag: 'div' }),
      'components/kader/kader.html':
        '<ul data-tall><li>Eins</li><li>Zwei</li><li>Drei</li><li>Vier</li><li>Fünf</li></ul><h3>{{ rolle() }}</h3>@if (verletzt()) {<em>verletzt</em>}<button type="button" etToggletip="Bis Mai" [etToggletipOpen]="true" placement="bottom">Vertrag</button>',
      'components/kader/kader.css':
        ':host { display: block; background: rgb(225, 232, 240); } ul { float: right; width: 200px; margin: 0; padding: 20px; list-style: none; line-height: 48px; background: rgb(20, 40, 90); color: white; } h3 { margin: 0; } button:hover { background: rgb(255, 236, 170); }',
      'components/kader/kader.component.ts':
        'export class Kader { public rolle = input.required<string>(); public verletzt = input(false); }',
    },
  },
};

/** How many tall children the value tables show, and what of another row stands over one of them. */
const overTallIn = () => {
  const cells = [
    ...document.querySelectorAll('[data-frame-box] [data-design-host]:not([inert]) [data-use-table] [data-use-cell]'),
  ].filter((one) => one.checkVisibility());
  const rows = cells.map((cell) => {
    const box = (one) => one.getBoundingClientRect();

    return {
      tall: box(cell.querySelector('[data-tall]')),
      others: [cell.querySelector('[data-use]'), ...cell.closest('tr').querySelectorAll('[data-use-cell-title], th')]
        .filter((one) => one.checkVisibility())
        .map(box),
    };
  });
  const isOver = (one, other) =>
    Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
    Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;

  return {
    tall: rows.length,
    open: document.querySelectorAll('[data-design-host]:not([inert]) .et-overlay-runtime-pane').length,
    over: rows.filter(({ tall }, at) =>
      rows.some(({ others }, other) => other !== at && others.some((one) => isOver(tall, one))),
    ).length,
  };
};

for (const [name, { part, files }] of Object.entries(FLOATING))
  test(
    `${name}: no row stands over a child that is taller than its use and than what is open at it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const read = () =>
        canvas()
          .evaluate(overTallIn)
          .catch(() => ({ tall: 0, open: 0 }));
      await pick(part);
      await waitFor(
        async () => {
          const { tall, open } = await read();

          return tall > 1 && open >= tall;
        },
        'the table with what is open in it',
        60_000,
      );
      await page.waitForTimeout(3000);
      await shot(`own-tall-child-${name}`);
      assert.equal((await read()).over, 0);
    },
  );

/** Resolves once every frame of the canvas is drawn and nothing in them has changed for 30 painted frames. */
const standsStill = () =>
  new Promise((resolve) => {
    let last = '';
    let same = 0;
    const read = () => {
      const all = [...document.querySelectorAll('[data-frame-box]')];
      const isDrawn = all.length > 0 && !document.querySelector('et-design-component-site:not([data-ready])');
      const now = all.map((frame) => JSON.stringify(frame.getBoundingClientRect()) + frame.outerHTML).join();
      same = isDrawn && now === last ? same + 1 : 0;
      last = now;
      if (same < 30) requestAnimationFrame(read);
      else resolve(true);
    };
    read();
  });
const BEUTEL_CSS = 'components/beutel/beutel.css';
/** Invariant: each use stays tall enough to hold what is open at it, also while that is not in place yet. A row that gets room has it placed anew, which hides that it stayed behind. */
const ROOMY = {
  shop: {
    part: 'Beutel',
    files: {
      ...FLOATING.shop.files,
      [BEUTEL_CSS]: `${FLOATING.shop.files[BEUTEL_CSS]} :host { display: flow-root; padding: 100px 0 300px; }`,
    },
  },
  club: {
    part: 'Tor',
    files: {
      ...CLUB,
      'elements/spieltag/spieltag.html':
        '<h1>Tore</h1><div studio-component-tor name="Nord"></div><div style="height: 300px"></div><div studio-component-tor name="Ost" [zu]="true"></div><div style="height: 300px"></div>',
      'components/tor/tor.json': JSON.stringify({ name: 'Tor', tag: 'div' }),
      'components/tor/tor.html':
        '<strong>Einlass</strong><h3>{{ name() }}</h3>@if (zu()) {<em>zu</em>}<button type="button" etToggletip="Ab 17 Uhr" [etToggletipOpen]="true" placement="bottom">Zeiten</button>',
      'components/tor/tor.css':
        ':host { display: block; position: relative; height: 500px; padding: 100px 0 0 160px; background: rgb(225, 232, 240); font-size: 18px; } strong { position: absolute; top: -20px; left: 24px; padding: 10px 16px; background: rgb(20, 40, 90); color: white; } h3 { margin: 0; } button:hover { background: rgb(255, 236, 170); }',
      'components/tor/tor.component.ts':
        'export class Tor { public name = input.required<string>(); public zu = input(false); }',
    },
  },
};

/** How far below its trigger each hint of the value tables stands, in px of the drawing; a text for a table whose hints do not match its triggers. */
const belowTriggersIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].flatMap((frame) => {
    const scale = frame.getBoundingClientRect().width / frame.offsetWidth;
    const boxesOf = (query) =>
      [...frame.querySelectorAll(`[data-design-host]:not([inert]) ${query}`)]
        .filter((one) => one.checkVisibility())
        .map((one) => one.getBoundingClientRect());
    const triggers = boxesOf('[data-use-table] [data-use-cell] button');
    const panes = boxesOf('.et-overlay-runtime-pane');
    if (!boxesOf('[data-use-table]').length) return [];

    return triggers.length && panes.length === triggers.length
      ? triggers.map(({ bottom }, at) => Math.round((panes[at].top - bottom) / scale))
      : [`${panes.length} open at ${triggers.length} triggers`];
  });

for (const [name, { part, files }] of Object.entries(ROOMY))
  test(`${name}: at the first opening each hint stands clear of its own trigger`, { timeout: 300_000 }, async (t) => {
    const { canvas, pick, shot } = await openProduct(t, files);
    const read = () =>
      canvas()
        .evaluate(belowTriggersIn)
        .catch(() => []);
    await canvas().evaluate(standsStill);
    await pick(part);
    const isMatched = (gaps) => gaps.length > 1 && gaps.every(Number.isFinite);
    await waitFor(async () => isMatched(await read()), 'the table with what is open in it', 60_000).catch(
      () => undefined,
    );
    await canvas().evaluate(standsStill);
    await shot(`own-hint-clear-${name}`);
    const gaps = await read();
    assert.ok(isMatched(gaps) && gaps.every((gap) => gap >= 4 && gap <= 16), JSON.stringify(gaps));
  });

const STICKING = {
  shop: {
    part: 'Dose',
    files: {
      ...SHOP,
      'elements/regal/regal.html':
        '<h2>Dosen</h2><p studio-component-dose sorte="Huila"></p><p studio-component-dose sorte="Nyeri" [neu]="true"></p><button et-button type="button">Kaufen<i style="position: absolute; bottom: 60%; left: 4px; padding: 6px; background: rgb(122, 74, 33); color: white">Neu</i></button>',
      'components/dose/dose.json': JSON.stringify({ name: 'Dose', tag: 'p' }),
      'components/dose/dose.html':
        '<img alt="" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2790%27 height=%2744%27%3E%3Crect width=%2790%27 height=%2744%27 fill=%27brown%27/%3E%3C/svg%3E">{{ sorte() }}@if (neu()) {<em>neu</em>}',
      'components/dose/dose.css':
        ':host { position: relative; margin: 0; padding: 24px; border: 2px solid rgb(122, 74, 33); font-size: 22px; } :host:hover { background: rgb(255, 236, 170); } img { position: absolute; bottom: 100%; left: 0; }',
      'components/dose/dose.component.ts':
        'export class Dose { public sorte = input.required<string>(); public neu = input(false); }',
    },
  },
  club: ROOMY.club,
};

const namesUnderUsesIn = () =>
  [...document.querySelectorAll('[data-frame-box]')].map((frame) => {
    const boxesOf = (query) =>
      [...frame.querySelectorAll(query)]
        .filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map((one) => ({ text: one.textContent.trim(), box: one.getBoundingClientRect() }));
    const drawn = '[data-design-host]:not([inert])';
    const names = boxesOf(`${drawn} :is([data-use-title], [data-use-cell-title], [data-use-table] th)`);
    const uses = `${drawn} :is([data-use-row], [data-use-cell]) > :not([data-use-title])`;
    const painted = boxesOf(`${uses}, :is(${uses}) *, ${drawn} .et-overlay-runtime-pane`);
    const isOver = ({ box: one }, { box: other }) =>
      Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
      Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;

    return {
      names: names.filter(({ text }) => text).length,
      covered: names.filter((name) => name.text && painted.some((one) => isOver(one, name))).map(({ text }) => text),
    };
  });

for (const [name, { part, files }] of Object.entries(STICKING))
  for (const row of [part, ...(name === 'shop' ? ['Button'] : [])])
    test(
      `${name}: a child that stands out above its use leaves each name of ${row} free`,
      { timeout: 300_000 },
      async (t) => {
        const { canvas, pick, shot } = await openProduct(t, files);
        const read = () =>
          canvas()
            .evaluate(namesUnderUsesIn)
            .catch(() => []);
        await pick(row);
        await waitFor(async () => (await read()).some(({ names }) => names > 1), 'the names of the rows', 60_000);
        await canvas().evaluate(standsStill);
        await shot(`row-name-${name}-${row}`);
        assert.deepEqual(
          (await read()).flatMap(({ covered }) => covered),
          [],
        );
      },
    );

const nestedIn = (inner) =>
  [...document.querySelectorAll('[data-frame-box]')].map((frame) => {
    const edge = frame.getBoundingClientRect();
    const zoom = edge.width / frame.offsetWidth;
    const isOver = (one, other) =>
      Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 &&
      Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1;
    const boxOf = (one) => one.getBoundingClientRect();
    const drawn = '[data-design-host]:not([inert])';
    const panes = [...frame.querySelectorAll(`${drawn} .et-overlay-runtime-pane`)];
    const seen = panes.filter((one) => one.checkVisibility() && isOver(boxOf(one), edge));
    const nested = seen.filter((one) => one.textContent.trim().startsWith(inner));
    const names = [...frame.querySelectorAll(`${drawn} [data-use-title], ${drawn} [data-use-cell-title]`)].filter(
      (one) => one.checkVisibility(),
    );
    const isAt = (trigger, pane) => {
      const gapX = Math.max(pane.left - trigger.right, trigger.left - pane.right) / zoom;
      const gapY = Math.max(pane.top - trigger.bottom, trigger.top - pane.bottom) / zoom;

      return Math.max(gapX, gapY) < 20 && Math.min(gapX, gapY) * zoom < -trigger.height / 2;
    };
    const triggers = seen.flatMap((one) => [...one.querySelectorAll('[aria-expanded="true"]')]);

    return {
      frame: frame.dataset.frameBox,
      height: frame.offsetHeight,
      isTable: !!frame.querySelector('[data-use-table]'),
      around: seen.length - nested.length,
      stray: panes.filter((one) => one.checkVisibility() && !seen.includes(one)).length,
      nested: nested.length,
      atTheirTrigger: triggers.filter((one) => nested.filter((pane) => isAt(boxOf(one), boxOf(pane))).length === 1)
        .length,
      names: names.length,
      rooms: [...frame.querySelectorAll(`${drawn} [data-use-row], ${drawn} [data-use-cell]`)].map(
        (one) => one.style.cssText,
      ),
      covered: names.filter((one) => seen.some((pane) => isOver(boxOf(pane), boxOf(one)))).length,
      cut: seen.filter((one) => {
        const box = boxOf(one);

        return (
          box.left < edge.left - 1 ||
          box.right > edge.right + 1 ||
          box.top < edge.top - 1 ||
          box.bottom > edge.bottom + 1
        );
      }).length,
    };
  });

for (const [name, { part, inner, sdkRow, files }] of Object.entries(NESTED))
  for (const row of [part, ...(sdkRow ? [sdkRow] : [])])
    test(
      `${name}: what opens from within an opened thing stands at its trigger in each frame of ${row}`,
      { timeout: 300_000 },
      async (t) => {
        const { page, canvas, pick, shot } = await openProduct(t, files);
        const read = () =>
          canvas()
            .evaluate(nestedIn, inner)
            .catch(() => []);
        await pick(row);
        const isDrawn = (frames) =>
          frames.length > 0 && frames.every((one) => /^drawing-/u.test(one.frame) && one.around);
        await waitFor(async () => isDrawn(await read()), `${row} with what is open in it`, 60_000);
        await page.waitForTimeout(3000);
        await shot(`nested-open-${name}-${row}`);
        const frames = await read();
        assert.ok(isDrawn(frames));
        await page.waitForTimeout(1500);
        assert.deepEqual(
          (await read()).map(({ rooms }) => rooms),
          frames.map(({ rooms }) => rooms),
          'the room of each row stays',
        );
        if (row === part) assert.deepEqual(new Set(frames.map(({ isTable }) => isTable)), new Set([true, false]));
        for (const { frame, height, isTable, names, around, stray, nested, atTheirTrigger, covered, cut } of frames) {
          assert.ok(names || !isTable, `${frame} names its rows`);
          assert.equal(stray, 0, `${frame} paints nothing of a row that is not laid out`);
          assert.deepEqual(
            { nested, atTheirTrigger, covered, cut },
            { nested: around, atTheirTrigger: around, covered: 0, cut: 0 },
            frame,
          );
          if (row === part && !isTable) assert.ok(height < 400, `${frame} fits what is open: ${height}`);
        }
      },
    );
