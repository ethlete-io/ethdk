import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { standInListsOf } from './sdk-drawings.mjs';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { startStateOf } from './product-state.mjs';
import { roundRenderOf } from './round-render.mjs';
import { holdDrawingPlace, placeStandOf } from './drawing-places.mjs';
import {
  alikeRowsOf,
  homesOf,
  leavingOf,
  leavingOwnOf,
  heldElsewhereOf,
  statesLeavingOf,
  mergedPairsOf,
  pairsToTry,
  sdkAlikeOf,
  seenPairsOf,
  twinsOf,
} from './sdk-alike.mjs';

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

test('a component that takes the size of its place is compared once the place is known, and anew at another one', async (t) => {
  const { folder, part } = productOf(t);
  const drawings = part.drawings.map((one) => ({ ...one, isTable: true, isSizedByPlace: true }));
  const component = { id: 'feld', name: 'Feld', drawings };
  const places = [];
  const { warm, placeKnown } = alikeWith([], {
    renderSdkPart: async (_state, _page, { place }) => {
      places.push(place.width);

      return STEADY;
    },
  });
  const stand = placeStandOf(folder);
  await warm(folder, { pages: [{ page: { component: {}, components: [component] } }] });
  holdDrawingPlace(folder, 'feld', { width: 300, stand: 'older' }, { isSizeOnly: true });
  await placeKnown(folder);
  assert.deepEqual(places, []);
  for (const width of [300, 300, 620]) {
    holdDrawingPlace(folder, 'feld', { width, stand }, { isSizeOnly: true });
    await placeKnown(folder);
  }
  assert.deepEqual(places, [300, 300, 620, 620]);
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

const UNTITLED = {
  'the table that leaves for the columns of another one': {
    home: htmlOf.columns({ rest: 'Default', ':hover': 'Hover' }),
    own: `${htmlOf.columns({ rest: 'Schmal', 'fuge=weit': 'Weit' })}<tr data-use-line="rest"><td></td></tr>`,
    ids: ['fuge=weit'],
    named: { heim: { columns: 'Fuge: Schmal, Weit' } },
  },
  'the table that leaves for the rows of another one': {
    home: htmlOf.rows({ rest: 'Default', ':hover': 'Hover' }),
    own: `${htmlOf.columns({ rest: 'Default' })}<tr data-use-line="fuge=weit"><td></td></tr>`,
    ids: ['fuge=weit'],
    named: { heim: {} },
  },
  'the table that stays': {
    own: `${htmlOf.columns({ rest: 'Default', ':hover': 'Hover' })}<tr data-use-line="fuge=weit"><td></td></tr>`,
    ids: [':hover', 'fuge=weit'],
    named: { fuge: { columns: 'Hover' } },
  },
  'the row that stays': {
    own: '<div data-use-row="fuge=weit"><i></i></div>',
    ids: ['fuge=weit'],
    named: { fuge: {} },
  },
};

for (const [name, { home, own, ids, named }] of Object.entries(UNTITLED))
  test(`a line without a title is not named: ${name}`, (t) => {
    const { folder, part } = drawnProductOf(t, [...(home ? [['heim', 'Heim', home]] : []), ['fuge', 'Fuge', own]]);
    const left = leavingOf(folder, part, { rows: { fuge: ids }, homes: home ? { fuge: 'heim' } : {} });
    for (const [id, names] of Object.entries(named)) assert.deepEqual(left[id]?.names ?? {}, names);
    assert.equal(!!left.fuge.isGone, !!home);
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
  assert.deepEqual(told, [{}, { [part.id]: { 'feld-states': { ids: ['touched=true'], names: {} } } }]);
  writeFileSync(join(folder, FOUNDATIONS), ':root { --grund: black; }');
  const again = warm(folder, state);
  assert.deepEqual(told.at(-1), {});
  await again;
});

test('the component that is opened is compared before all that wait, until then only its use at rest is seen', async (t) => {
  const { folder, part, state } = productOf(t);
  const ids = ['eins', 'zwei', 'drei'];
  state.pages[0].page.sdkParts = ids.map((id) => ({ ...part, id }));
  const answered = [];
  const told = [];
  const { warm, open } = alikeWith([STEADY], {
    pauseMs: 20,
    onAnswer: ({ part: id }) => answered.push(id),
    onLeaving: (_, parts, waiting) => told.push({ parts, waiting }),
  });
  const run = warm(folder, state);
  open(basename(folder), 'drei');
  await run;
  assert.deepEqual(answered, ['drei', 'eins', 'zwei']);
  assert.deepEqual(
    told[0].waiting.drei['feld-states'].ids,
    ROWS.filter((id) => id !== 'rest'),
  );
  assert.deepEqual(Object.keys(told[1].waiting), ['eins', 'zwei']);
  assert.ok(told[1].parts.drei);
});

test('a comparison that runs is kept while files of other parts change', async (t) => {
  const { folder, part, state } = productOf(t);
  const answered = [];
  const inPicture = [];
  const { warm, alikeOf } = alikeWith([], {
    renderSdkPart: async () => {
      inPicture.shift()?.();

      return STEADY;
    },
    onAnswer: ({ part: id }) => answered.push(id),
  });
  let again;
  inPicture.push(() => (again = warm(folder, { ...state })));
  await warm(folder, state);
  assert.deepEqual(answered, [part.id]);
  assert.ok(alikeOf(folder, part));
  await again;
  assert.deepEqual(answered, [part.id]);
});

test('an answer of a run that another read replaced is told at once, not after the next pause', async (t) => {
  const { folder, part, state } = productOf(t);
  const told = [];
  let again;
  const { warm, stop } = alikeWith([], {
    pauseMs: 400,
    renderSdkPart: async () => {
      again ??= warm(folder, { ...state });

      return STEADY;
    },
    onLeaving: (_, parts) => told.push(Object.keys(parts)),
  });
  await warm(folder, state);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(told, [[], [], [part.id]]);
  stop();
  await again;
});

test('a component that is opened waits for one picture of a comparison that runs, not for all of it', async (t) => {
  const { folder, part, state } = productOf(t);
  state.pages[0].page.sdkParts = ['eins', 'zwei'].map((id) => ({ ...part, id }));
  const drawn = [];
  const { warm, open } = alikeWith([], {
    renderSdkPart: async (_state, _page, { id }) => {
      drawn.push(id);
      if (drawn.length === 1) open(basename(folder), 'zwei');

      return STEADY;
    },
  });
  await warm(folder, state);
  assert.deepEqual(drawn.slice(0, 5), ['eins', 'zwei', 'zwei', 'eins', 'eins']);
});

test('while somebody works on the product only the component that is open is compared, the others after it', async (t) => {
  const { folder, part, state } = productOf(t);
  const ids = ['eins', 'zwei', 'drei'];
  state.pages[0].page.sdkParts = ids.map((id) => ({ ...part, id }));
  const answered = [];
  const told = [];
  const { warm, open } = alikeWith([STEADY], {
    onAnswer: ({ part: id }) => answered.push(id),
    onLeaving: (_, parts, waiting) => told.push({ parts, waiting }),
  });
  await warm(folder, state, { isOpenedOnly: true });
  assert.deepEqual(answered, []);
  assert.deepEqual(Object.keys(told[0].waiting), ids);
  open(basename(folder), 'zwei');
  for (let left = 200; !told.at(-1).parts.zwei && left; left--) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(answered, ['zwei']);
  assert.ok(told.at(-1).parts.zwei);
  await warm(folder, state);
  assert.deepEqual(answered, ['zwei', 'eins', 'drei']);
});

test('a component whose view is closed waits like all others, also behind one of a product opened later', async (t) => {
  const [first, second] = [productOf(t), productOf(t)];
  const order = async (steps) => {
    const answered = [];
    const { warm, open } = alikeWith([STEADY], { onAnswer: ({ part: id }) => answered.push(id) });
    const named = ({ part, state }, ids) => {
      const [{ page }] = state.pages;

      return { ...state, pages: [{ page: { ...page, sdkParts: ids.map((id) => ({ ...part, id })) } }] };
    };
    const runs = [warm(first.folder, named(first, ['eins', 'zwei', 'drei']))];
    steps({ open, runs, later: () => warm(second.folder, named(second, ['vier', 'acht'])) });
    await Promise.all(runs);
    for (let left = 200; answered.length < 3 + 2 * (runs.length - 1) && left; left--)
      await new Promise((resolve) => setTimeout(resolve, 5));

    return answered;
  };
  const [one, two] = [first, second].map(({ folder }) => basename(folder));
  assert.deepEqual(
    await order(({ open }) => {
      open(one, 'drei');
      open(one, null);
    }),
    ['eins', 'zwei', 'drei'],
  );
  assert.deepEqual(
    await order(({ open, runs, later }) => {
      open(one, 'drei');
      runs.push(later());
      open(two, 'acht');
    }),
    ['acht', 'vier', 'eins', 'zwei', 'drei'],
  );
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
const PAIR_TITLES = { rest: 'Default', ':hover': 'Hover', ':focus-visible': 'Focus' };

const { ids, colour, rest, others } = {
  ...{ ids: ['zustand', 'offen', 'geschlossen'], colour: 'farbe=holz' },
  rest: { rest: 10, ':hover': 20 },
  others: { rest: 40, ':hover': 50 },
};

const [states, first, second] = ids;
const last = Object.keys(rest).at(-1);
const leaving = (t, tables) => {
  const lineOf = (id, title) => `<tr data-use-line="${id}"><th scope="row">${title}</th></tr>`;
  const table = `${htmlOf.columns(Object.fromEntries(Object.keys(rest).map((id) => [id, PAIR_TITLES[id]])))}${lineOf('rest', 'Haus')}${lineOf(colour, 'Zwei')}`;
  const { folder, part } = drawnProductOf(t, [
    [states, 'States', htmlOf.rows(Object.fromEntries(Object.keys(rest).map((id) => [id, PAIR_TITLES[id]])))],
    [first, 'Eins', table],
    [second, 'Zwei', table],
  ]);
  const values = Object.entries(rest);
  const shots = [
    {
      ...{ id: `drawing-${states}`, width: WIDTH },
      bitmap: Buffer.concat(values.map(([, value]) => Buffer.alloc(WIDTH * 4, value))),
      sections: values.map(([id], y) => ({ id, x: 0, y, width: WIDTH, height: 1 })),
    },
    ...[first, second].map((id, at) => ({ ...gridOf(tables[at])[0], id: `drawing-${id}` })),
  ];

  return leavingOf(folder, part, {
    rows: alikeRowsOf(part, shots),
    homes: homesOf(part, shots, () => true),
    twins: twinsOf(part, shots),
  });
};

test('a value stays with all its colours when one shows only in a state, and leaves when none shows', (t) => {
  const seen = { rest, [colour]: { ...rest, [last]: 99 } };
  assert.deepEqual(leaving(t, [seen, { rest, [colour]: rest }]), {
    [states]: { ids: [], names: { rows: 'Zwei: Haus, Zwei' } },
    [second]: { ids: ['rest', colour], names: {}, isGone: true },
  });
});

test('a colour without a look of its own is named at its own value, not at the component at rest', (t) => {
  const seen = { rest, [colour]: { ...rest, [last]: 99 } };
  assert.deepEqual(leaving(t, [seen, { rest: others, [colour]: others }]), {
    [second]: { ids: [colour], names: { lines: 'Zwei' } },
  });
});

test('of two values with the same look in every colour one stays and names the other', (t) => {
  const seen = { rest, [colour]: { ...rest, [last]: 99 } };
  assert.deepEqual(leaving(t, [seen, seen]), {
    [first]: { ids: [], names: { columns: 'Zwei' } },
    [second]: { ids: [], names: {}, isGone: true },
  });
});

/** The tables of an own component by their name: each line with its title and one color value for each column. */
const ownTablesOf = (t, id, { columns, tables }) => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-own-alike-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const drawn = tables.map(({ name, isRest, lines }, index) => {
    const drawing = `${id}-use-inputs-${index + 1}`;
    const file = join(folder, 'components', id, 'drawings', drawing, `${drawing}.component.ts`);
    mkdirSync(dirname(file), { recursive: true });
    const heads = columns.map(([key, title]) => `<th scope="col" data-use-column="${key}">${title}</th>`);
    const rows = Object.entries(lines).map(
      ([key, [title]]) => `<tr data-use-line="${key}"><th scope="row">${title}</th></tr>`,
    );
    writeFileSync(file.replace('.component.ts', '.html'), [...heads, ...rows].join(''));
    const cells = Object.entries(lines).flatMap(([line, [, ...values]]) =>
      values.map((value, at) => ({ line, column: columns[at][0], value })),
    );

    return {
      drawing: { id: drawing, name, file, isTable: true, ...(isRest && { isRest }) },
      shot: {
        id: `drawing-${drawing}`,
        width: WIDTH,
        hiddenRows: 0,
        bitmap: Buffer.concat(cells.map(({ value }) => Buffer.alloc(WIDTH * 4, value))),
        sections: cells.map((cell, y) => ({
          ...cell,
          id: `${cell.line} ${cell.column}`,
          x: 0,
          y,
          width: WIDTH,
          height: 1,
        })),
      },
    };
  });

  return leavingOwnOf(
    folder,
    { id, drawings: drawn.map(({ drawing }) => drawing) },
    drawn.map(({ shot }) => shot),
  );
};

test('shop: a row of an own component leaves for an equal one, the one at rest keeps its name', (t) => {
  const found = ownTablesOf(t, 'knopf', {
    columns: [
      ['rest', 'Default'],
      [':hover', 'Hover'],
      [':focus-visible', 'Focus'],
    ],
    tables: [
      {
        name: 'Knopf',
        isRest: true,
        lines: {
          'art=leise': ['Leise', 10, 20, 20],
          rest: ['Voll', 10, 20, 20],
          'art=laut': ['Laut', 10, 90, 90],
          'art=gross': ['Gross', 10, 90, 90],
        },
      },
    ],
  });
  assert.deepEqual(found, {
    'knopf-use-inputs-1': {
      ids: ['art=leise', 'art=gross', ':focus-visible'],
      names: {},
      notes: ['Voll = Leise', 'Laut = Gross', 'Hover = Focus'],
    },
  });
});

test('a row of a table without row titles is noted under the name of its table', (t) => {
  const columns = [
    ['rest', 'Default'],
    [':hover', 'Hover'],
  ];
  const shop = ownTablesOf(t, 'knopf', {
    columns,
    tables: [
      { name: 'Knopf', isRest: true, lines: { rest: ['Voll', 10, 20], 'art=leise': ['Leise', 10, 60] } },
      { name: 'Besetzt: An', lines: { 'besetzt=true': ['', 10, 20] } },
    ],
  });
  assert.deepEqual(shop['knopf-use-inputs-1'].notes, ['Voll = Besetzt: An']);
  const club = ownTablesOf(t, 'spiel', {
    columns,
    tables: [
      { name: 'Heim · Offen', isRest: true, lines: { rest: ['', 10, 20] } },
      { name: 'Live: An', lines: { 'live=true': ['', 10, 20], 'eng=true': ['Eng', 30, 60] } },
    ],
  });
  assert.deepEqual(club['spiel-use-inputs-1'].notes, ['Heim · Offen = Live: An']);
});

test('club: a table leaves for the equal one at rest, a flag for the row at rest of another table', (t) => {
  const found = ownTablesOf(t, 'spiel', {
    columns: [
      ['rest', 'Default'],
      [':hover', 'Hover'],
    ],
    tables: [
      { name: 'Heim', lines: { rest: ['Offen', 10, 20], 'stand=aus': ['Aus', 30, 40] } },
      { name: 'Gast', isRest: true, lines: { rest: ['Offen', 10, 20], 'stand=aus': ['Aus', 30, 40] } },
      { name: 'Spiel', lines: { 'live=true': ['Live', 10, 20], 'eng=true': ['Eng', 10, 60] } },
    ],
  });
  assert.deepEqual(found, {
    'spiel-use-inputs-1': { ids: [], names: {}, isGone: true },
    'spiel-use-inputs-2': { ids: [], names: {}, notes: ['Gast = Heim', 'Offen = Live'] },
    'spiel-use-inputs-3': { ids: ['live=true'], names: {} },
  });
});

const inputs = { fehlerhaft: 'fehlerhaft=true', beruehrt: 'beruehrt=true', breit: 'breit=true' };
const looks = {
  ...{ rest: 10, 'fehlerhaft=true': 10, 'beruehrt=true': 10, 'breit=true': 10 },
  ...{ 'fehlerhaft=true beruehrt=true': 90, 'fehlerhaft=true breit=true': 10, 'beruehrt=true breit=true': 11 },
};
const seen = ['fehlerhaft=true beruehrt=true'];

test('an input without a look of its own is seen with another one only where both together look new', () => {
  const values = Object.entries(inputs).map(([key, id]) => ({ key, id }));
  const pairs = pairsToTry(values);
  assert.equal(pairs.length, 3);
  const pictures = new Map(
    Object.entries(looks).map(([id, value]) => [id, { size: '1x1', bytes: Buffer.alloc(4, value) }]),
  );
  assert.deepEqual(seenPairsOf(pictures, pairs), seen);
});

test('pairs that look alike are one, the first names the others', () => {
  const looks = new Map(
    Object.entries({ ab: 10, ac: 90, bc: 11 }).map(([id, value]) => [
      id,
      { size: '1x1', bytes: Buffer.alloc(4, value) },
    ]),
  );
  const pairOf = (id) => ({ id, pair: { ids: [...id], values: {} } });
  assert.deepEqual(mergedPairsOf(['ab', 'ac', 'bc'].map(pairOf), looks), [
    { ids: ['a', 'b'], values: {}, also: [['b', 'c']] },
    { ids: ['a', 'c'], values: {} },
  ]);
});

const lineOf = (id, title) => `<table><tr data-use-line="${id}"><th scope="row">${title}</th></tr></table>`;

const PAIR_ROWS = {
  tischlerei: {
    drawings: [
      [
        'zustand',
        'States',
        htmlOf.rows({ rest: 'Default', 'nass=true': 'Nass', 'rau=true': 'Rau', 'alt=true': 'Alt' }),
      ],
      ['holz', 'Tisch · Holz', htmlOf.rows({ 'holz=eiche': 'Eiche', 'holz=ulme': 'Ulme' })],
    ],
    homes: { holz: 'zustand' },
    rows: { zustand: ['nass=true', 'rau=true', 'alt=true'], holz: ['holz=eiche'] },
    pairs: {
      zustand: [
        {
          ids: ['nass=true', 'rau=true'],
          also: [['nass=true', 'holz=eiche']],
          values: { nass: true, rau: true },
          lists: { fehler: ['x'] },
        },
      ],
    },
    leaving: {
      zustand: {
        ids: ['nass=true', 'rau=true', 'alt=true'],
        names: { rows: 'Alt' },
        pairs: [
          {
            id: 'nass=true rau=true',
            title: 'Nass · Rau',
            also: 'Nass · Holz: Eiche',
            values: { nass: true, rau: true },
            lists: { fehler: ['x'] },
          },
        ],
      },
      holz: { ids: ['holz=eiche'], names: {} },
    },
  },
  lagerleitstand: {
    drawings: [
      ['tor', 'Tor', htmlOf.columns({ 'eng=true': 'Eng' })],
      ['lage', 'Lage', htmlOf.columns({ rest: 'Default', 'eng=true': 'Eng', 'laut=true': 'Laut' })],
      ['ton', 'Ton', htmlOf.columns({ rest: 'Default', 'eng=true': 'Eng' }) + lineOf('ton=tief', 'Tief')],
    ],
    homes: { tor: 'lage' },
    rows: { tor: ['eng=true'], lage: ['eng=true', 'laut=true'] },
    pairs: {
      tor: [
        { ids: ['eng=true', 'laut=true'], values: { eng: true, laut: true } },
        { ids: ['eng=true', 'ton=tief'], values: { eng: true, ton: 'tief' } },
      ],
    },
    leaving: {
      tor: { ids: ['eng=true'], names: {}, isGone: true },
      lage: {
        ids: ['eng=true', 'laut=true'],
        names: {},
        pairs: [{ id: 'eng=true laut=true', title: 'Eng · Laut', values: { eng: true, laut: true } }],
      },
    },
  },
};

for (const [name, { drawings, leaving, ...answer }] of Object.entries(PAIR_ROWS))
  test(`${name}: a pair is a row of the first drawing that stays, its values leave the names at rest`, (t) => {
    const { folder, part } = drawnProductOf(t, drawings);
    assert.deepEqual(leavingOf(folder, part, answer), leaving);
  });

test('two values of one input are never tried together', () => {
  const values = [
    { key: 'art', id: 'art=a' },
    { key: 'art', id: 'art=b' },
    { key: 'ton', id: 'ton=rot' },
  ];
  assert.deepEqual(
    pairsToTry(values).map(({ id }) => id),
    ['art=a ton=rot', 'art=b ton=rot'],
  );
});

test('an empty list gets a stand-in entry by its type, one of an unknown type none', () => {
  assert.deepEqual(standInListsOf('SelectComponent'), { errors: [{ kind: 'stand-in', message: 'Select' }] });
  assert.deepEqual(standInListsOf('RatingComponent'), { errors: [{ kind: 'stand-in', message: 'Rating' }] });
  assert.deepEqual(standInListsOf('TableComponent'), {});
});

const PAIRED = {
  tischlerei: {
    kind: 'SelectComponent',
    hidden: 'invalid',
    opener: 'touched',
    own: 'required',
    lists: { errors: [{ kind: 'stand-in', message: 'Select' }] },
  },
  lagerleitstand: { kind: 'ButtonComponent', hidden: 'loading', opener: 'stretchContents', own: 'disabled' },
};

for (const [name, { kind, hidden, opener, own, lists }] of Object.entries(PAIRED))
  test(`${name}: behind all comparisons a value without a look is stored with the one it is seen with, a stopped run goes on`, async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'studio-pairs-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const id = `${name}-use-states`;
    const dir = join(folder, SDK_DRAWINGS_DIR, name, id);
    mkdirSync(dir, { recursive: true });
    const ids = ['rest', ':hover', `${hidden}=true`, `${opener}=true`, `${own}=true`];
    writeFileSync(join(dir, `${id}.html`), ids.map((one) => `<div data-use-row="${one}"></div>`).join(''));
    const drawing = { id, name: 'States', kind, inputs: {}, file: join(dir, `${id}.component.ts`) };
    const part = { id: name, name, drawings: [drawing], inputStarts: { [kind]: {} } };
    const told = [];
    const batches = [];
    const asked = [];
    let isStopped = false;
    const shotOf = (rows) => ({
      id: 'drawing-x',
      width: 1,
      hiddenRows: 0,
      bitmap: Buffer.concat(rows.map(({ look }) => Buffer.alloc(4, look))),
      sections: rows.map((row, y) => ({ ...row, x: 0, y, width: 1, height: 1 })),
    });
    const renderSdkPart = async (_state, _page, { drawings, pairs }) => {
      if (!pairs)
        return {
          shots: [
            {
              ...shotOf(ids.map((one) => ({ id: one, look: [':hover', `${own}=true`].includes(one) ? 50 : 10 }))),
              id: `drawing-${id}`,
            },
          ],
        };
      batches.push(told.length);
      asked.push(...Object.values(pairs).flat());
      if (batches.length === 3 && !isStopped) {
        isStopped = true;
        throw Object.assign(new Error('given up'), { isGivenUp: true });
      }

      return {
        shots: drawings.map((one) =>
          shotOf(
            pairs[one.id].map(({ slot, id: tried, values }) => ({
              ...{ id: slot, tried },
              look: values[hidden] && values[opener] ? 90 : 10,
            })),
          ),
        ),
      };
    };
    const leaving = [];
    const alike = sdkAlikeOf({
      renderSdkPart,
      pauseMs: 0,
      onAnswer: () => told.push('rows'),
      onLeaving: (_folder, parts) => leaving.push(parts[name]?.[id]?.pairs?.map((pair) => pair.id)),
    });
    await alike.warm(folder, { pages: [{ page: { component: {}, sdkParts: [part] } }] });
    assert.ok(isStopped);
    assert.ok(
      batches.every((answers) => answers === 1),
      'no pair is drawn before the comparison',
    );
    assert.equal(batches.length, 5, 'only the batch that was given up is drawn again');
    assert.deepEqual(alike.pairsOf(folder, part), {
      [id]: [
        {
          ids: [`${opener}=true`, `${hidden}=true`],
          values: { [hidden]: true, [opener]: true },
          ...(lists && { lists }),
        },
      ],
    });
    assert.ok(!asked.some(({ id: tried }) => tried.includes(own)), 'a value with a look of its own is not paired');
    assert.deepEqual(leaving.at(-1), [`${opener}=true ${hidden}=true`], 'the row is told once the pairs are drawn');
    writeFileSync(join(dir, `${id}.css`), 'div { color: red }');
    assert.equal(alike.pairsOf(folder, part), null, 'a changed drawing has no pairs yet');
  });

const PAGE = 'pages/start/page.html';
const USES = {
  tischlerei: {
    part: 'button',
    input: 'iconAlignment',
    plain: '<button et-button type="button">Anfragen</button>',
    telling: '<button et-button type="button"><i ngProjectAs="[etIcon]"></i>Merken</button>',
    other: '<button et-button type="button">Merken <b>jetzt</b></button>',
    isSeen: (cell) => cell.includes('<i '),
  },
  lagerleitstand: {
    part: 'select',
    input: 'filterMode',
    plain: '<et-form-field><et-select aria-label="Tor" /></et-form-field>',
    telling:
      '<et-form-field><et-select aria-label="Halle"><et-select-option value="1">Nord</et-select-option></et-select></et-form-field>',
    other: '<et-form-field><et-label>Rampe</et-label><et-select /></et-form-field>',
    isSeen: (cell) => cell.includes('et-select-option'),
  },
};

const useProductOf = async (t, { part: id, input, isSeen }, uses) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-uses-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, '.ethlete', 'design', `produkt-${basename(root).toLowerCase()}`);
  const write = (own) =>
    writeFileSync(
      join(folder, PAGE),
      `<section data-section="probe" data-name="Probe">${own.map((use) => `<p>${use}</p>`).join('')}</section>`,
    );
  mkdirSync(join(folder, dirname(PAGE)), { recursive: true });
  writeFileSync(join(folder, 'pages/start/page.json'), '{ "free": true, "split": true }');
  writeFileSync(join(folder, 'pages/start/page.css'), '');
  writeFileSync(join(folder, 'pages/start/page.component.ts'), 'export class Seite {}');
  write(uses);
  const read = async () => {
    const state = await startStateOf(folder);
    const part = state.pages.flatMap(({ page }) => page.sdkParts ?? []).find((one) => one.id.endsWith(id));

    return { state: { pages: [{ page: { component: {}, sdkParts: [part] } }] }, part };
  };
  const htmlOf = (file) => readFileSync(file.replace('.component.ts', '.html'), 'utf8').split('@for (studioRow')[0];
  const renderSdkPart = async (_state, _page, { drawings }) => ({
    shots: drawings.map((drawing) => {
      const html = htmlOf(drawing.file);
      const sections = [
        ...[...html.matchAll(/<div data-use-row="([^"]*)"/gu)].map(([, row]) => ({ id: row, look: row })),
        ...html
          .split('<tr data-use-line="')
          .slice(1)
          .flatMap((text) => {
            const line = text.slice(0, text.indexOf('"'));

            return text
              .split('<td data-use-column="')
              .slice(1)
              .map((cell) => {
                const column = cell.slice(0, cell.indexOf('"'));
                const use = cell
                  .slice(cell.indexOf('>'), cell.indexOf('</td>'))
                  .replace(/<span data-use-cell-title>.*?<\/span>/u, '');
                const look = isSeen(use) ? use : use.replace(new RegExp(` ${input}="[^"]*"`, 'gu'), '');

                return { id: `${line} ${column}`, line, column, look };
              });
          }),
      ];

      return {
        id: `drawing-${drawing.id}`,
        width: 1,
        hiddenRows: 0,
        bitmap: Buffer.concat(sections.map(({ look }) => createHash('sha256').update(look).digest().subarray(0, 4))),
        sections: sections.map(({ id, line, column }, y) => ({ id, line, column, x: 0, y, width: 1, height: 1 })),
      };
    }),
  });
  const htmlsOf = ({ drawings }) => Object.fromEntries(drawings.map((one) => [one.shows.input, htmlOf(one.file)]));
  const leftTries = () =>
    readdirSync(join(folder, SDK_DRAWINGS_DIR), { recursive: true }).filter((path) => path.includes('-try-'));

  return { folder, write, read, renderSdkPart, htmlsOf, leftTries };
};

const viewsInto = (views) => (_folder, parts, waiting) =>
  views.push(Object.keys(waiting).length ? 'waiting' : Object.keys(parts).length ? 'finished' : 'none');

for (const [name, uses] of Object.entries(USES)) {
  const { input, plain, telling, other, isSeen } = uses;

  test(`${name}: an input without a look on the first use is drawn on the one that shows it, every other one stays`, async (t) => {
    const { folder, read, write, renderSdkPart, htmlsOf, leftTries } = await useProductOf(t, uses, [
      plain,
      other,
      telling,
    ]);
    const told = [];
    const views = [];
    const alike = sdkAlikeOf({
      renderSdkPart,
      pauseMs: 0,
      onUses: async (_folder, inputs) => {
        told.push(inputs);
        assert.deepEqual([...new Set(views)], ['waiting'], 'no answer before the choice is drawn');
        void alike.warm(folder, (await read()).state);
      },
      onLeaving: viewsInto(views),
    });
    const first = await read();
    const before = htmlsOf(first.part);
    assert.ok(!Object.values(before).some(isSeen));
    await alike.warm(folder, first.state);
    assert.deepEqual(
      told.flat().map((one) => one.input),
      [input],
    );
    assert.deepEqual(leftTries(), []);

    const second = await read();
    const after = htmlsOf(second.part);
    assert.ok(isSeen(after[input]));
    assert.deepEqual({ ...after, [input]: before[input] }, before);
    await alike.warm(folder, second.state);
    assert.equal(told.length, 1, 'the choice holds');
    assert.deepEqual([...new Set(views)], ['waiting', 'finished']);

    write([plain, other]);
    assert.deepEqual(htmlsOf((await read()).part), before, 'the first use again when the chosen one is gone');
  });

  test(`${name}: an input that no use shows stays on the first one, until a use comes that shows it`, async (t) => {
    const { folder, read, write, renderSdkPart, htmlsOf } = await useProductOf(t, uses, [plain, other]);
    const told = [];
    let renders = 0;
    const alike = sdkAlikeOf({
      renderSdkPart: (...given) => (renders++, renderSdkPart(...given)),
      pauseMs: 0,
      onUses: (_folder, inputs) => told.push(inputs),
    });
    const first = await read();
    await alike.warm(folder, first.state);
    assert.deepEqual(told, []);
    const made = renders;
    const again = await read();
    await alike.warm(folder, again.state);
    assert.equal(renders, made, 'no use is tried twice');
    assert.deepEqual(htmlsOf(again.part), htmlsOf(first.part));

    write([plain, other, telling]);
    await alike.warm(folder, (await read()).state);
    assert.equal(told.length, 1);
  });

  test(`${name}: an opened component ends in one answer on every way a choice can go`, async (t) => {
    const readAgain = async ({ alike, folder, read, options }) =>
      void alike.warm(folder, (await read()).state, options);
    const WAYS = {
      'nothing better': { own: [plain, other], chosen: 0 },
      'no picture of a try': { chosen: 0, draw: () => assert.fail('no picture') },
      'a try that looks different each time': {
        chosen: 0,
        draw: (drawn) => ({
          shots: drawn.shots.map((shot) => ({ ...shot, bitmap: randomBytes(shot.bitmap.length) })),
        }),
      },
      'the files of a try removed by another read': {
        chosen: 1,
        again: readAgain,
        draw: (drawn, { at, drawing }) => {
          if (at === 1) rmSync(dirname(drawing.file), { recursive: true });

          return drawn;
        },
      },
      'the agent works': { chosen: 1, again: readAgain, options: { isOpenedOnly: true } },
      'no read after the choice': { chosen: 1 },
      'a choice that looks alike in its place': { chosen: 1, again: readAgain, isAlikeInPlace: true },
    };
    for (const [way, { own = [plain, telling], chosen, draw, again, options, isAlikeInPlace }] of Object.entries(
      WAYS,
    )) {
      const { folder, read, renderSdkPart } = await useProductOf(t, uses, own);
      const views = [];
      const told = [];
      let at = 0;
      const alike = sdkAlikeOf({
        pauseMs: 0,
        renderSdkPart: async (state, page, part) => {
          const drawn = await renderSdkPart(state, page, part);
          const [drawing] = part.drawings;
          if (drawing.id.includes('-try-')) return draw ? draw(drawn, { at: ++at, drawing }) : drawn;
          if (!isAlikeInPlace) return drawn;

          return { shots: drawn.shots.map((shot) => ({ ...shot, bitmap: Buffer.alloc(shot.bitmap.length) })) };
        },
        onUses: (_folder, inputs) => {
          told.push(inputs);

          return again?.({ alike, folder, read, options });
        },
        onLeaving: viewsInto(views),
      });
      const { state, part } = await read();
      alike.open(basename(folder), part.id);
      await alike.warm(folder, state, options);
      // Order: a read after the choice starts a run of its own behind the first one.
      for (let turn = 0; turn < 50 && views.at(-1) !== 'finished'; turn++)
        await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(told.length, chosen, way);
      assert.deepEqual(
        views.filter((view, index) => view !== views[index - 1]),
        ['waiting', 'finished'],
        way,
      );
      alike.stop();
    }
  });

  test(`${name}: a try leaves no file when Studio closes or another read comes in the middle`, async (t) => {
    for (const end of ['close', 'switch', 'failure']) {
      const { folder, read, renderSdkPart, leftTries } = await useProductOf(t, uses, [plain, telling]);
      let tries = 0;
      const { state } = await read();
      const alike = sdkAlikeOf({
        pauseMs: 0,
        onUses: () => assert.fail('a run that ended chooses nothing'),
        renderSdkPart: async (...given) => {
          if (!given[2].drawings[0].id.includes('-try-')) return renderSdkPart(...given);
          tries++;
          assert.ok(leftTries().length);
          if (end === 'close') alike.stop();
          if (end === 'switch') void alike.warm(folder, { pages: [] });
          if (end === 'failure') throw new Error('no picture');

          return renderSdkPart(...given);
        },
      });
      await alike.warm(folder, state);
      assert.equal(tries, 1);
      assert.deepEqual(leftTries(), []);
    }
  });
}

const ALL_STATES = new Set([':hover', ':focus-visible', ':hover:active']);
const VIEWS = [
  { id: 'scrollable', states: ALL_STATES },
  { id: 'button', states: ALL_STATES },
  { id: 'own:sorte', attribute: 'studio-component-sorte', states: ALL_STATES },
  { id: 'own:spiel', attribute: 'studio-component-spiel', states: new Set() },
  { id: 'own:gast', attribute: 'studio-component-gast', states: new Set([':focus-visible']) },
];
const at = (tag, ...attributes) => ({ tag, attributes });

/** Two drawings of one component: its states once, and each value of an input in every state. */
const statesOf = (own) => {
  const states = { id: 'states', name: 'States' };
  const table = { id: 'farbe', name: 'Farbe' };
  const shotWith = (id, sections) => ({
    id: `drawing-${id}`,
    width: WIDTH,
    bitmap: Buffer.concat(sections.map((_, at) => Buffer.alloc(WIDTH * 4, at * 20))),
    sections: sections.map((section, y) => ({ ...section, x: 0, y, width: WIDTH, height: 1 })),
  });

  return statesLeavingOf(
    [table, states],
    [
      shotWith(
        'farbe',
        ['rot', 'blau'].flatMap((line) =>
          ['rest', ':hover'].map((column) => ({ id: `${line} ${column}`, line, column, own: own[line]?.[column] })),
        ),
      ),
      shotWith('states', [{ id: 'rest' }, { id: ':hover', own: own.rest }]),
    ],
    heldElsewhereOf({ id: 'scrollable' }, VIEWS),
  );
};
const changed = (change) => ({ change });

const HELD = {
  'a link of the page': { heldBy: [at('a', 'class', 'href')], isGone: true },
  'a button with a view of its own': { heldBy: [at('button', 'et-button')], isGone: true },
  'what a component of the product draws': { heldBy: [at('b'), at('li', 'studio-component-sorte')], isGone: true },
  'a component of the product without a view': { heldBy: [at('b'), at('li', 'studio-component-preis')], isGone: false },
  'a component whose view shows no states': { heldBy: [at('b'), at('li', 'studio-component-spiel')], isGone: false },
  'a component whose view shows only another state': {
    heldBy: [at('b'), at('li', 'studio-component-gast')],
    isGone: false,
  },
  'a button inside a component whose view shows no states': {
    heldBy: [at('button', 'et-button'), at('li', 'studio-component-spiel')],
    isGone: true,
  },
  'a part without a view': { heldBy: [at('input'), at('et-segmented-button')], isGone: false },
  'another use of the same part': { heldBy: [at('et-scrollable')], isGone: false },
};

for (const [name, { heldBy, isGone }] of Object.entries(HELD))
  test(`${name}: its states leave what holds it only when they stand elsewhere`, () => {
    const ownOf = (change) => ({ ':hover': { change, heldBy } });
    const own = { rest: ownOf('grund')[':hover'], rot: ownOf('rand'), blau: ownOf('schrift') };
    const all = { ids: [':hover'], cells: [] };
    assert.deepEqual(statesOf(own), isGone ? { farbe: all, states: all } : {});
  });

test('a state stands beside a value only where it changes the component in another way', () => {
  const same = { rest: changed('rand'), rot: { ':hover': changed('rand') }, blau: { ':hover': changed('rand') } };
  assert.deepEqual(statesOf(same), { farbe: { ids: [':hover'], cells: [] } });
  assert.deepEqual(statesOf({ ...same, blau: { ':hover': changed('grund') } }), {
    farbe: { ids: [], cells: ['rot :hover'] },
  });
  assert.deepEqual(statesOf({ ...same, rest: changed('schrift') }), {});
});
