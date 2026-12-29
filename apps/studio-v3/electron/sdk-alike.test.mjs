import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { roundRenderOf } from './round-render.mjs';
import { alikeRowsOf, homesOf, leavingOf, sdkAlikeOf } from './sdk-alike.mjs';

const WIDTH = 4;
const ROWS = ['rest', 'touched=true', 'busy=true'];
const FOUNDATIONS = 'foundations/farben.css';

const productOf = (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-sdk-alike-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, SDK_DRAWINGS_DIR, 'feld', 'feld.component.ts');
  const files = {
    [FOUNDATIONS]: ':root { --grund: white; }',
    [file.slice(folder.length + 1)]: 'export class Feld {}',
    [file.slice(folder.length + 1).replace('.component.ts', '.html')]: ROWS.map(
      (id) => `<div data-use-row="${id}"></div>`,
    ).join(''),
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  const part = { id: 'feld', drawings: [{ id: 'feld-states', name: 'States', kind: 'Feld', file }] };

  return { folder, part, state: { pages: [{ page: { component: {}, sdkParts: [part] } }] } };
};

/** One picture with a line of one color value for each row; a row without a value is missing. */
const pictureOf = (values, hiddenRows = 0) => {
  const drawn = values.flatMap((value, at) => (value === null ? [] : [{ id: ROWS[at], value }]));

  return {
    shots: [
      {
        id: 'drawing-feld-states',
        width: WIDTH,
        hiddenRows,
        bitmap: Buffer.concat(drawn.map(({ value }) => Buffer.alloc(WIDTH * 4, value))),
        sections: drawn.map(({ id }, y) => ({ id, x: 0, y, width: WIDTH, height: 1 })),
      },
    ],
  };
};

const alikeWith = (pictures, more = {}) => {
  const made = [];
  const alike = sdkAlikeOf({
    pauseMs: 1,
    renderSdkPart: async () => {
      made.push(pictures[Math.min(made.length, pictures.length - 1)]);

      return made.at(-1);
    },
    ...more,
  });

  return { ...alike, made };
};

const STEADY = pictureOf([200, 201, 204]);

test('a difference of one step of a color is the same picture, a larger one is not', async (t) => {
  const { folder, part, state } = productOf(t);
  const { warm, alikeOf } = alikeWith([STEADY]);
  await warm(folder, state);
  assert.deepEqual(alikeOf(folder, part), { 'feld-states': ['touched=true'] });
});

test('a picture without all rows, or unlike the next one, gives no answer but one later try', async (t) => {
  for (const unsteady of [[pictureOf([null, 201, 204])], [STEADY, pictureOf([200, 250, 204])]]) {
    const { folder, part, state } = productOf(t);
    const { warm, alikeOf, made } = alikeWith([...unsteady, STEADY]);
    await warm(folder, state);
    assert.deepEqual(alikeOf(folder, part), { 'feld-states': ['touched=true'] });
    assert.equal(made.length, unsteady.length + 2);
  }
});

test('a component that never holds still is tried twice, also when the product is read again', async (t) => {
  const { folder, part, state } = productOf(t);
  const { warm, alikeOf, made } = alikeWith([pictureOf([200, null, 204])]);
  await warm(folder, state);
  await warm(folder, state);
  assert.equal(alikeOf(folder, part), null);
  assert.equal(made.length, 2);
});

test('a row that is hidden on purpose does not count as missing', async (t) => {
  const { folder, part, state } = productOf(t);
  const { warm, alikeOf } = alikeWith([pictureOf([200, 200, null], 1)]);
  await warm(folder, state);
  assert.deepEqual(alikeOf(folder, part), { 'feld-states': ['touched=true'] });
});

test('after an edit of the foundations the old answer is not used', async (t) => {
  const { folder, part, state } = productOf(t);
  const { warm, alikeOf } = alikeWith([STEADY, STEADY, pictureOf([200, 90, 200])]);
  await warm(folder, state);
  appendFileSync(join(folder, FOUNDATIONS), ':root { --grund: black; }');
  assert.equal(alikeOf(folder, part), null);
  await warm(folder, state);
  assert.deepEqual(alikeOf(folder, part), { 'feld-states': ['busy=true'] });
});

const slowWindowOf = (events) => {
  let giveUp = () => undefined;

  return class {
    webContents = {
      setFrameRate: () => undefined,
      setWindowOpenHandler: () => undefined,
      on: () => undefined,
      executeJavaScript: async (code) => {
        if (code.includes('.giveUpSdkPart(')) giveUp(new Error('given up'));
        if (code.includes('.renderSdkPart(')) {
          events.push('comparison');
          await new Promise((resolve, reject) => {
            giveUp = reject;
            setTimeout(resolve, 2000);
          });
          events.push('comparison made');
        }
        if (code.includes('.render(')) events.push('round');

        return { frames: [] };
      },
    };
    loadURL = async () => undefined;
    isDestroyed = () => false;
    destroy = () => events.push('window lost');
  };
};

test('a render somebody waits for ends a comparison that runs, and none starts beside it', async (t) => {
  const { folder, state } = productOf(t);
  const events = [];
  const renderer = roundRenderOf({ BrowserWindow: slowWindowOf(events), url: 'file:///x/' });
  const { warm, stop } = alikeWith([], { renderSdkPart: renderer.renderSdkPart, isBusy: renderer.isBusy });
  const until = async (isTrue) => {
    while (!isTrue()) await new Promise((resolve) => setTimeout(resolve, 2));
  };
  const compared = warm(folder, state);
  await until(() => events.length);
  await Promise.all([renderer.render({}, 1, 'a'), renderer.render({}, 1, 'b')]);
  assert.deepEqual(events, ['comparison', 'round', 'round']);
  await until(() => events.length > 3);
  assert.equal(events[3], 'comparison', 'it is made again afterwards');
  stop();
  await renderer.render({}, 1, 'c');
  await compared;
  assert.deepEqual(events.slice(4), ['round']);
});

const gridOf = (lines) => {
  const cells = Object.entries(lines).flatMap(([line, columns]) =>
    Object.entries(columns).flatMap(([column, value]) => (value === null ? [] : [{ line, column, value }])),
  );

  return [
    {
      id: 'drawing-knopf',
      width: WIDTH,
      hiddenRows: 0,
      bitmap: Buffer.concat(cells.map(({ value }) => Buffer.alloc(WIDTH * 4, value))),
      sections: cells.map(({ line, column }, y) => ({
        ...{ id: `${line} ${column}`, line, column },
        ...{ x: 0, y, width: WIDTH, height: 1 },
      })),
    },
  ];
};
const GRID = { drawings: [{ id: 'knopf', name: 'Filled', kind: 'Knopf' }] };

for (const [name, { lines, alike }] of Object.entries({
  'a column that shows its value in one line only is different': {
    lines: {
      rest: { rest: 10, ':hover': 10, 'laut=true': 11 },
      'farbe=rot': { rest: 90, ':hover': 95, 'laut=true': 90 },
    },
    alike: { knopf: ['laut=true'] },
  },
  'a line is compared with the line at rest in the same column': {
    lines: {
      rest: { rest: 10, ':hover': 50 },
      'farbe=blau': { rest: 10, ':hover': 50 },
      'farbe=rot': { rest: 10, ':hover': 60 },
    },
    alike: { knopf: ['farbe=blau'] },
  },
  'without a rest beside it nothing is alike': {
    lines: { 'farbe=blau': { 'form=rund': 10, 'form=eckig': 10 }, 'farbe=rot': { 'form=rund': 10, 'form=eckig': 10 } },
    alike: {},
  },
  'a rest that is missing for one cell gives no answer for its column': {
    lines: { rest: { rest: 10, 'laut=true': 10 }, 'farbe=rot': { rest: null, 'laut=true': 10 } },
    alike: {},
  },
}))
  test(`in a grid ${name}`, () => assert.deepEqual(alikeRowsOf(GRID, gridOf(lines)), alike));

const htmlOf = {
  rows: (rows) =>
    Object.entries(rows)
      .map(([id, title]) => `<div data-use-row="${id}"><div data-use-title>${title}</div></div>`)
      .join(''),
  columns: (columns) =>
    `<table><tr>${Object.entries(columns)
      .map(([id, title]) => `<th scope="col" data-use-column="${id}">${title}</th>`)
      .join('')}</tr></table>`,
};

/** A product with one component whose drawings are `[id, name, markup]`. */
const drawnProductOf = (t, drawings) => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-sdk-leaving-'));
  t.after(() => rmSync(folder, { recursive: true }));

  return {
    folder,
    part: {
      id: 'teil',
      drawings: drawings.map(([id, name, html]) => {
        const file = join(folder, SDK_DRAWINGS_DIR, 'teil', id, `${id}.component.ts`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file.replace('.component.ts', '.html'), html);

        return { id, name, kind: 'Teil', file };
      }),
    },
  };
};

test('a value that looks like the rest leaves its drawing and is named at the rest, a drawing without a row leaves', (t) => {
  const { folder, part } = drawnProductOf(t, [
    ['zustand', 'States', htmlOf.rows({ rest: 'Default', 'zu=true': 'Zu' })],
    ['art', 'Feld · Art', htmlOf.rows({ 'art=a&#38;b': 'A&#38;b', 'art=lang': 'Lang' })],
    ['ton', 'Ton', htmlOf.rows({ 'ton=rot': 'Rot' })],
  ]);
  const homes = { art: 'zustand', ton: 'zustand' };
  assert.deepEqual(
    leavingOf(folder, part, { homes, rows: { zustand: ['zu=true'], art: ['art=a&b'], ton: ['ton=rot'] } }),
    {
      zustand: { ids: ['zu=true'], names: { rows: 'Zu · Art: A&b · Ton: Rot' } },
      art: { ids: ['art=a&b'], names: {} },
      ton: { ids: ['ton=rot'], names: {}, isGone: true },
    },
  );
});

test('a grid leaves only when the component at rest in another one can carry its names', (t) => {
  const { folder, part } = drawnProductOf(t, [
    ['voll', 'Voll', htmlOf.columns({ rest: 'Default', ':hover': 'Hover' })],
    ['breit', 'Breit', htmlOf.columns({ rest: 'Aus', 'breit=true': 'An' })],
  ]);
  const rows = { breit: ['breit=true'] };
  assert.deepEqual(leavingOf(folder, part, { rows, homes: { breit: 'voll' } }), {
    voll: { ids: [], names: { columns: 'Breit: Aus, An' } },
    breit: { ids: ['breit=true'], names: {}, isGone: true },
  });
  assert.deepEqual(leavingOf(folder, part, { rows, homes: {} }), {
    breit: { ids: ['breit=true'], names: { columns: 'An' } },
  });
});

test('the home of a grid shows the same component at rest', () => {
  const drawings = ['voll', 'breit', 'gedrueckt'].map((id) => ({ id, name: id, kind: 'Knopf' }));
  const shots = [10, 10, 90].map((value, at) => ({
    ...gridOf({ rest: { rest: value } })[0],
    id: `drawing-${drawings[at].id}`,
  }));
  assert.deepEqual(
    homesOf({ drawings }, shots, ({ id }) => id === 'voll'),
    { breit: 'voll' },
  );
});

test('what leaves is told with the answer and taken back by an edit', async (t) => {
  const { folder, part, state } = productOf(t);
  const told = [];
  const { warm } = alikeWith([STEADY], { onLeaving: (_, parts) => told.push(parts) });
  await warm(folder, state);
  assert.deepEqual(told, [{}, { [part.id]: { 'feld-states': { ids: ['touched=true'], names: { rows: 'true' } } } }]);
  writeFileSync(join(folder, FOUNDATIONS), ':root { --grund: black; }');
  const again = warm(folder, state);
  assert.deepEqual(told.at(-1), {});
  await again;
});

test('a value beside its states leaves only when it looks like the component at rest in every one', () => {
  const values = {
    'fuge=eng': { rest: 10, ':hover': 20, ':active': 10 },
    'fuge=weit': { rest: 10, ':hover': 30, ':active': 10 },
  };
  const states = Object.entries({ rest: 10, ':hover': 20, ':active': 10 });
  const part = { drawings: ['zustand', 'fuge'].map((id) => ({ id, name: id, kind: 'Teil' })) };
  const zustand = {
    ...{ id: 'drawing-zustand', width: WIDTH },
    bitmap: Buffer.concat(states.map(([, value]) => Buffer.alloc(WIDTH * 4, value))),
    sections: states.map(([id], y) => ({ id, x: 0, y, width: WIDTH, height: 1 })),
  };
  const shots = [zustand, { ...gridOf(values)[0], id: 'drawing-fuge' }];
  assert.deepEqual(alikeRowsOf(part, shots), { zustand: [':active'], fuge: ['fuge=eng', ':active'] });
  assert.deepEqual(
    homesOf(part, shots, () => true),
    { fuge: 'zustand' },
  );
});
