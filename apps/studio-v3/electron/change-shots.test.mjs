import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedRowsOf, changeShotsOf, openedPlaceOf, placeOf } from './change-shots.mjs';

const WIDTH = 4;
const pictureOf = (...parts) => {
  const rows = parts.flatMap(([color, count]) => Array.from({ length: count }, () => color));

  return {
    width: WIDTH,
    height: rows.length,
    data: Buffer.concat(rows.map((color) => Buffer.alloc(WIDTH * 4, color))),
  };
};

test('the changed rows lie between what both pictures share at the top and at the bottom', () => {
  const before = pictureOf([10, 100], [20, 50], [30, 100]);
  assert.equal(changedRowsOf(before, pictureOf([10, 100], [21, 50], [30, 100])), null, 'noise is no change');
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [90, 50], [30, 100])), { top: 100, bottom: 150 });
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [20, 50], [90, 40], [30, 100])), {
    top: 150,
    bottom: 190,
  });
  assert.deepEqual(changedRowsOf(before, pictureOf([10, 100], [30, 100])), { top: 100, bottom: 100 });
});

test('the place has a little of its neighbours, and never the whole of a tall one', () => {
  assert.deepEqual(placeOf(6600, { top: 1000, bottom: 1600 }), { top: 920, bottom: 1680 });
  assert.deepEqual(placeOf(6600, { top: 1200, bottom: 1240 }), { top: 1120, bottom: 1320 });
  assert.deepEqual(placeOf(6600, { top: 1600, bottom: 6600, start: 4000 }), { top: 3920, bottom: 6320 });
  assert.deepEqual(placeOf(6600, { top: 0, bottom: 6600 }, true), { top: 0, bottom: 6600 });
});

test('what a press opened is shown in one screen of its device, wherever it stands', () => {
  assert.deepEqual(openedPlaceOf(3200, { top: 1600, bottom: 1700, screen: 800 }), { top: 1250, bottom: 2050 });
  assert.deepEqual(openedPlaceOf(3200, { top: 20, bottom: 120, screen: 800 }), { top: 0, bottom: 800 });
  assert.deepEqual(openedPlaceOf(3200, { top: 3100, bottom: 3200, screen: 800 }), { top: 2400, bottom: 3200 });
  assert.deepEqual(openedPlaceOf(3200, { top: 1000, bottom: 2600, screen: 800 }), { top: 1000, bottom: 1800 });
  assert.deepEqual(openedPlaceOf(500, { top: 100, bottom: 200, screen: 800 }), { top: 0, bottom: 500 });
});

const LAYOUTS = [
  {
    product: 'tischlerei',
    section: 'kopf',
    sections: [
      { id: 'kopf', x: 0, y: 0, width: 8, height: 60 },
      { id: 'werke', x: 0, y: 60, width: 8, height: 900 },
      { id: 'fragen', x: 0, y: 960, width: 8, height: 640 },
    ],
    unsteady: { x: 2, y: 300, width: 4, height: 200 },
  },
  {
    product: 'lagerleitstand',
    section: 'navigation',
    sections: [
      { id: 'navigation', x: 0, y: 0, width: 2, height: 1600 },
      { id: 'kennzahlen', x: 2, y: 0, width: 6, height: 400 },
      { id: 'auftraege', x: 2, y: 400, width: 6, height: 1200 },
    ],
    unsteady: { x: 3, y: 100, width: 4, height: 150 },
  },
];

/** `changeShotsOf` for a page whose `unsteady` box has another color in every picture; a variant paints `painted` on top. */
const looksOf = async ({ section, sections, unsteady }, painted = []) => {
  const drawn = [];
  const saved = [];
  const renderBitmaps = async ({ layoutRounds }, _round, id, { device }) => {
    drawn.push(`${device}:${id}`);
    const [width, height] = [8, 1600];
    const data = Buffer.alloc(width * height * 4, 10);
    const paint = (box, color) => {
      for (let y = box.y; y < box.y + box.height; y++) {
        data.fill(color, (y * width + box.x) * 4, (y * width + box.x + box.width) * 4);
      }
    };
    if (unsteady) paint(unsteady, 40 + drawn.length * 10);
    if (layoutRounds[0].variants[0].page.component === 'neu') for (const box of painted) paint(box, 250);

    return { shots: [{ device, width, height, bitmap: data, sections }] };
  };
  const result = await changeShotsOf({
    state: { page: { component: 'jetzt' } },
    id: 'a',
    section,
    component: 'neu',
    pageNow: new Map(),
    dir: '/shots',
    renderBitmaps,
    savePng: async (_path, { height, bitmap }) => saved.push({ height, last: bitmap.at(-1) }),
  });

  return { ...result, saved, drawn };
};

for (const layout of LAYOUTS) {
  const [own] = layout.sections;

  test(`${layout.product}: a round that looks the same shows no other section that is only drawn differently`, async () => {
    const { shots, unchanged } = await looksOf(layout);
    assert.deepEqual(shots, []);
    assert.deepEqual(unchanged, ['desktop', 'phone']);
  });

  test(`${layout.product}: a change outside the section of its round is shown where it is`, async () => {
    const { shots, saved, unchanged, places } = await looksOf(layout, [{ x: 2, y: 1540, width: 6, height: 60 }]);
    const place = { top: 1540, bottom: 1600 };
    assert.deepEqual(places, { desktop: place, phone: place });
    assert.deepEqual(
      shots.map(({ device, height }) => [device, height]),
      [
        ['desktop', 140],
        ['phone', 140],
      ],
    );
    assert.ok(saved.every(({ last }) => last === 250));
    assert.deepEqual(unchanged, []);
  });

  test(`${layout.product}: the changed section of the round is shown, without a second picture of the page`, async () => {
    const { shots, drawn } = await looksOf(layout, [{ x: 0, y: 10, width: 2, height: 20 }]);
    assert.deepEqual(
      shots.map(({ height }) => height),
      [Math.min(1600, own.height + 80), Math.min(1600, own.height + 80)],
    );
    assert.equal(drawn.length, 4);
  });

  test(`${layout.product}: a page that is drawn the same way needs no second picture when nothing changed`, async () => {
    const { unchanged, drawn } = await looksOf({ ...layout, unsteady: null });
    assert.deepEqual(unchanged, ['desktop', 'phone']);
    assert.equal(drawn.length, 4);
  });
}

test('a device whose picture stays the same is left out, and the page as it is renders once', async () => {
  const drawn = [];
  const saved = [];
  const sections = [{ id: 'eins', x: 0, y: 0, width: WIDTH, height: 200 }];
  const renderBitmaps = async ({ layoutRounds }, _round, id, { device }) => {
    const { component } = layoutRounds[0].variants[0].page;
    drawn.push(`${device}:${component}`);
    const { data, ...size } = pictureOf([component === 'neu' && device === 'phone' ? 90 : 10, 200]);

    return { shots: [{ device, ...size, bitmap: data, sections }] };
  };
  const pageNow = new Map();
  const shotsOf = (id, component) =>
    changeShotsOf({
      state: { page: { component: 'jetzt' } },
      id,
      section: 'eins',
      component,
      pageNow,
      dir: '/shots',
      renderBitmaps,
      savePng: async (path) => saved.push(path),
    });
  assert.deepEqual(await shotsOf('a', 'neu'), {
    shots: [{ device: 'phone', width: WIDTH, height: 200, path: '/shots/a-phone.png' }],
    findings: [],
    unchanged: ['desktop'],
    places: {},
  });
  assert.deepEqual(await shotsOf('b', 'gleich'), {
    shots: [],
    findings: [],
    unchanged: ['desktop', 'phone'],
    places: {},
  });
  assert.deepEqual(saved, ['/shots/a-phone.png']);
  assert.equal(drawn.filter((one) => one.endsWith(':jetzt')).length, 2);
});

test('a new section is shown whole with both of its neighbours, a tall one in several pictures', async () => {
  const shotsOf = async (height, isListed) => {
    const old = [
      { id: 'eins', y: 0, height: 300 },
      { id: 'zwei', y: 300, height: 300 },
    ];
    const next = [old[0], ...(isListed ? [{ id: 'neu', y: 300, height }] : []), { ...old[1], y: 300 + height }];
    const renderBitmaps = async ({ layoutRounds }, _round, _id, { device }) => {
      const isNew = layoutRounds[0].variants[0].page.component === 'neu';
      const { data, ...size } = pictureOf([10, 300], ...(isNew ? [[90, height]] : []), [20, 300]);

      return { shots: [{ device, ...size, bitmap: data, sections: isNew ? next : old }] };
    };
    const { shots } = await changeShotsOf({
      state: { page: { component: 'jetzt' } },
      id: 'a',
      section: 'new-sections',
      isNew: true,
      component: 'neu',
      pageNow: new Map(),
      dir: '/shots',
      renderBitmaps,
      savePng: () => Promise.resolve(),
    });

    return shots.filter(({ device }) => device === 'phone').map((shot) => shot.height);
  };
  assert.deepEqual(await shotsOf(900, true), [1060]);
  assert.deepEqual(await shotsOf(900, false), [1060]);
  assert.deepEqual(await shotsOf(3000, true), [2400, 760]);
});

for (const [isNew, opened, heights] of [
  [false, { top: 1500, bottom: 1600, screen: 800 }, [800]],
  [false, null, [360]],
  [true, { top: 350, bottom: 400, screen: 800 }, [360]],
  [true, { top: 1500, bottom: 1600, screen: 800 }, [360, 800]],
])
  test(`a dimmed page ${isNew ? 'with a new section' : ''} shows ${heights.join(' and ')} rows, opened: ${opened?.top ?? 'nothing'}`, async () => {
    const saved = [];
    const section = { id: 'eins', x: 0, y: 300, width: WIDTH, height: 200 };
    const renderBitmaps = async ({ layoutRounds }, _round, _id, { device }) => {
      const isChanged = layoutRounds[0].variants[0].page.component === 'neu';
      const { data, ...size } = pictureOf([isChanged ? 90 : 10, 3200]);
      const sections = isChanged || !isNew ? [section] : [];

      return { shots: [{ device, ...size, bitmap: data, sections, ...(isChanged && opened ? { opened } : {}) }] };
    };
    const { shots } = await changeShotsOf({
      state: { page: { component: 'jetzt' } },
      id: 'a',
      section: isNew ? 'new-sections' : 'eins',
      isNew,
      component: 'neu',
      pageNow: new Map(),
      dir: '/shots',
      renderBitmaps,
      savePng: async (path) => saved.push(path),
    });
    assert.deepEqual(
      shots.filter(({ device }) => device === 'phone').map(({ height }) => height),
      heights,
    );
    assert.equal(new Set(saved).size, saved.length);
  });

test('what is broken in a changed place is reported, what the page already had is not', async () => {
  const finding = { device: 'phone', kind: 'cut', sectionId: 'eins', element: 'p', text: 'Alt', numbers: {} };
  const bar = { ...finding, kind: 'end-covered', element: 'nav' };
  const added = [
    { ...finding, text: 'Neu' },
    { ...finding, kind: 'tiny', text: 'Klein' },
  ];
  const renderBitmaps = async ({ layoutRounds }, _round, _id, { device }) => {
    const isNew = layoutRounds[0].variants[0].page.component === 'neu';
    const { data, ...size } = pictureOf([isNew ? 90 : 10, 200]);
    const found = isNew ? [finding, { ...bar, text: 'Neues Ende' }, ...added] : [finding, { ...bar, text: 'Ende' }];

    return { shots: [{ device, ...size, bitmap: data, sections: [] }], findings: device === 'phone' ? found : [] };
  };
  const { findings } = await changeShotsOf({
    state: { page: { component: 'jetzt' } },
    id: 'a',
    section: 'eins',
    component: 'neu',
    pageNow: new Map(),
    dir: '/shots',
    renderBitmaps,
    savePng: () => Promise.resolve(),
  });
  assert.deepEqual(findings, added);
});
