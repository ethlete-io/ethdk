import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  CHIP_H,
  collapsedRoundLabelOf,
  FRAME_MIN_H,
  layoutChangeNeedsFit,
  labelUnitOf,
  measuredHeightsOf,
  newRoundPanOf,
  PAGE_DESKTOP_W,
  PAGE_PHONE_W,
  pageLayoutOf,
  pageVariantsLayoutOf,
  pinsOnCanvasOf,
  openRoundsTextOf,
  ROW_LABEL_H,
  roundsLayoutOf,
  rowPanOf,
  viewShowsFrame,
  zoomByHandOf,
  zoomToFitHeight,
  workMarksOf,
} from '../src/app/canvas-layout.ts';
import { scaleRoundOf } from './spacing.mjs';

const LUFTIG_MEASURED_IN_APP = 730;

const spacingRound = scaleRoundOf(readFileSync(new URL('./fixtures/spacing-round-1.json', import.meta.url), 'utf8'), 1);

const optionOf = (scale) => ({
  ...scale,
  direction: null,
  palette: null,
  typography: null,
  spacing: scale,
  icons: null,
});

const layout = roundsLayoutOf({
  rounds: [
    {
      number: 1,
      note: spacingRound.note,
      title: 'Abstände',
      plural: 'Abstandsskalen',
      replies: spacingRound.replies,
      options: spacingRound.scales.map(optionOf),
    },
  ],
  current: optionOf(spacingRound.scales[1]),
  expanded: new Set(),
  heights: { 'r1:c': LUFTIG_MEASURED_IN_APP },
});

test('the Luftig frame takes the height its content measured in the app', () => {
  const luftig = layout.frames.find((frame) => frame.id === 'r1:c');

  assert.equal(luftig?.h, LUFTIG_MEASURED_IN_APP);
});

test('no frame overlaps the next one when a frame is taller than the minimum', () => {
  const byTop = [...layout.frames].sort((a, b) => a.y - b.y);
  for (let index = 1; index < byTop.length; index++) {
    const above = byTop[index - 1];
    assert.ok(byTop[index].y >= above.y + above.h, `${byTop[index].id} starts inside ${above.id}`);
  }
});

test('the canvas ends at the last frame of the newest round, with no reject tile below it', () => {
  const lastBottom = Math.max(...layout.frames.map((frame) => frame.y + frame.h));

  assert.equal('tile' in layout, false);
  assert.equal(layout.bounds.height, lastBottom);
});

const directionOf = (id) => ({
  id,
  name: `Richtung ${id}`,
  recommended: id === 'a',
  direction: null,
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
});
const directionRound = (number) => ({
  number,
  note: '',
  title: 'Richtung',
  plural: 'Richtungen',
  replies: [],
  options: ['a', 'b', 'c'].map(directionOf),
});

test('after Übernehmen the step shows only the adopted result, no rounds and no round headers', () => {
  const adopted = roundsLayoutOf({
    rounds: [directionRound(1), directionRound(2)],
    current: directionOf('b'),
    adoptedUpTo: 2,
    expanded: new Set(),
  });

  assert.deepEqual(
    adopted.rows.map((row) => row.id),
    ['current'],
  );
  assert.deepEqual(
    adopted.frames.map((frame) => frame.id),
    ['current'],
  );
});

test('a round after Übernehmen shows next to Aktuell, the rounds before it stay hidden', () => {
  const continued = roundsLayoutOf({
    rounds: [directionRound(1), directionRound(2), directionRound(3)],
    current: directionOf('b'),
    adoptedUpTo: 2,
    expanded: new Set([1, 2]),
  });

  assert.deepEqual(
    continued.rows.map((row) => row.id),
    ['current', 'round-3'],
  );
  assert.equal(continued.rows[1].toggle, null);
});

const viewOptionOf = (id) => ({ ...directionOf(id), view: { name: 'farben', ground: null } });

test('the options of a round with a view stand in one row below Aktuell, at equal tops', () => {
  const viewed = roundsLayoutOf({
    rounds: [1, 2].map((number) => ({ ...directionRound(number), options: ['a', 'b', 'c'].map(viewOptionOf) })),
    current: viewOptionOf('b'),
    expanded: new Set([1]),
    heights: { 'r2:b': LUFTIG_MEASURED_IN_APP },
  });
  const [current, ...newest] = viewed.frames.slice(0, 4);
  const older = viewed.frames.slice(4);

  assert.equal(new Set(newest.map((frame) => frame.y)).size, 1);
  assert.ok(newest[0].y >= current.y + current.h);
  for (let index = 1; index < newest.length; index++) {
    assert.ok(newest[index].x >= newest[index - 1].x + newest[index - 1].w);
  }
  assert.ok(viewed.rows.at(-1).y >= newest[0].y + LUFTIG_MEASURED_IN_APP);
  assert.deepEqual(
    older.map((frame) => frame.x),
    newest.map((frame) => frame.x),
  );
  assert.equal(viewed.bounds.width, newest.at(-1).x + newest.at(-1).w);
  assert.equal(viewed.bounds.height, older[0].y + older[0].h);
});

const ZOOMS = [0.1, 0.24, 0.68, 1, 4];
const richtungRounds = (expanded, zoom) =>
  roundsLayoutOf({
    rounds: [directionRound(1), directionRound(2), directionRound(3)],
    current: directionOf('b'),
    expanded,
    zoom,
  });
const labelBoxesOf = ({ rows, frames, bounds, zoom }) => {
  const unit = labelUnitOf(zoom);

  return [
    ...rows.map(({ id, y }) => ({ id, kind: 'row', x: 0, y, w: bounds.width, h: ROW_LABEL_H * unit })),
    ...frames.map(({ id, x, y, w, labelW }) => ({
      id,
      kind: 'chip',
      x,
      y: y - CHIP_H * unit,
      w: labelW ?? w,
      h: CHIP_H * unit,
    })),
  ];
};
const boxesOf = (layout) => [
  ...labelBoxesOf(layout).map((box) => ({ ...box, id: `${box.kind}:${box.id}`, frame: box.id })),
  ...layout.frames.map((frame) => ({ ...frame, id: `frame:${frame.id}`, frame: frame.id })),
];
const MIN_LABEL_GAP = 8;
const overlaps = (a, b, gap) => a.x < b.x + b.w && b.x < a.x + a.w && a.y - gap < b.y + b.h && b.y - gap < a.y + a.h;

for (const zoom of ZOOMS) {
  for (const expanded of [new Set(), new Set([1, 2])]) {
    test(`at ${zoom * 100}% zoom with rounds ${[...expanded].join(', ') || 'none'} open no label comes within 8 label px of a frame or another label`, () => {
      const boxes = boxesOf(richtungRounds(expanded, zoom));
      const gap = MIN_LABEL_GAP / Math.max(zoom, 0.25);
      for (const [index, a] of boxes.entries()) {
        for (const b of boxes.slice(index + 1)) {
          const nameOnItsFrame = a.frame === b.frame && a.id !== b.id;
          assert.ok(!overlaps(a, b, nameOnItsFrame ? 0 : gap), `${a.id} crowds ${b.id}`);
        }
      }
    });
  }

  test(`at ${zoom * 100}% zoom opening round 2 pushes round 1 down by more than its frames`, () => {
    const closed = richtungRounds(new Set(), zoom);
    const open = richtungRounds(new Set([2]), zoom);
    const rowY = (layout) => layout.rows.find((row) => row.id === 'round-1').y;
    const added = open.frames.filter((frame) => frame.round === 2).reduce((sum, frame) => sum + frame.h, 0);

    assert.ok(rowY(open) - rowY(closed) > added);
  });
}

test('a remembered view scrolled past the only frame of a shorter layout shows no frame', () => {
  const current = roundsLayoutOf({
    rounds: [],
    current: optionOf(spacingRound.scales[1]),
    expanded: new Set(),
    heights: {},
    zoom: 0.77,
  });
  const viewport = { width: 800, height: 760 };

  assert.equal(viewShowsFrame(current, { scale: 0.77, tx: 72, ty: -1100, ...viewport }), false);
  assert.equal(viewShowsFrame(current, { scale: 0.77, tx: 72, ty: 72, ...viewport }), true);
});

const page = { sections: [{ id: 'header', name: 'Kopf' }], free: { html: '', css: '' }, replies: [] };

test('the start page lays out as a wide desktop frame and a narrow phone frame side by side, the phone no taller than the desktop', () => {
  const layout = pageLayoutOf({
    option: { ...directionOf('page'), page },
    heights: { 'page:desktop': 2400, 'page:phone': 4100 },
  });
  const [desktop, phone] = layout.frames;

  assert.deepEqual(
    layout.frames.map((frame) => [frame.optionId, frame.w, frame.h]),
    [
      ['desktop', 1280, 2400],
      ['phone', 390, 2400],
    ],
  );
  assert.equal(phone.y, desktop.y);
  assert.ok(phone.x > desktop.x + desktop.w);
  assert.equal(layout.bounds.width, phone.x + phone.w);
  assert.equal(layout.bounds.height, desktop.y + desktop.h);
  assert.ok(layout.frames.every((frame) => frame.page === page && frame.round === null));
});

// Tom's decision of 16.12. and 23.12.: the phone frame is coupled to the height of the desktop frame beside it.
test('the phone frame is as tall as its page, at most as tall as the desktop frame, on the page and in a round', () => {
  const heightsOf = (id, desktop, phone) => ({ [`${id}:desktop`]: desktop, [`${id}:phone`]: phone });
  const framesOf = (desktop, phone) => ({
    page: pageLayoutOf({ option: { ...directionOf('page'), page }, heights: heightsOf('page', desktop, phone) }).frames,
    round: pageVariantsLayoutOf({
      rounds: [
        {
          number: 1,
          note: '',
          title: 'Seite',
          plural: 'Seiten',
          replies: [],
          options: [{ ...directionOf('a'), page }],
        },
      ],
      heights: heightsOf('r1:a', desktop, phone),
    }).frames,
  });

  for (const [name, heights, expected] of [
    ['longer than the desktop', [2400, 4100], [2400, 2400]],
    ['shorter than the desktop', [2400, 1700], [2400, 1700]],
    ['longer than a short desktop', [700, 1700], [700, 700]],
  ]) {
    for (const [place, frames] of Object.entries(framesOf(...heights))) {
      assert.deepEqual(
        frames.map((frame) => frame.h),
        expected,
        `${place}: ${name}`,
      );
    }
  }
});

test('a page that only a phone shows keeps its own height', () => {
  const { frames } = pageLayoutOf({
    option: { ...directionOf('page'), page },
    heights: { 'page:phone': 2100 },
    devicePages: { phone: page },
  });

  assert.deepEqual(
    frames.map((frame) => [frame.device, frame.h]),
    [['phone', 2100]],
  );
});

test('a comment on the phone frame of the start page pins on the phone frame', () => {
  const layout = pageLayoutOf({ option: { ...directionOf('page'), page } });
  const phone = layout.frames.find((frame) => frame.optionId === 'phone');
  const [pin] = pinsOnCanvasOf(layout, {
    pins: [{ id: 'k1', step: 'startseite', round: null, option: 'phone', x: 10, y: 20, text: 'Größer', sentAt: null }],
  });

  assert.deepEqual([pin.x, pin.y], [phone.x + 10, phone.y + 20]);
});

test('an alternative keeps its frame while its page measures 0 before it is drawn', () => {
  const rounds = [
    {
      number: 1,
      note: '',
      title: 'Startseite',
      plural: 'Varianten',
      replies: [],
      options: [{ ...directionOf('a'), page }],
    },
  ];
  const heightAfter = (...measures) =>
    pageVariantsLayoutOf({ rounds, heights: measures.reduce(measuredHeightsOf, {}) }).frames[0].h;

  assert.equal(heightAfter({ 'r1:a:desktop': 0 }), FRAME_MIN_H);
  assert.equal(heightAfter({ 'r1:a:desktop': 0 }, { 'r1:a:desktop': 120 }), 120);
  assert.equal(heightAfter({ 'r1:a:desktop': 120 }, { 'r1:a:desktop': 0 }), 120);
});

test('a section round lays out below the marked page as one desktop and phone pair per alternative', () => {
  const sectionPage = (layout) => ({ sections: [{ ...page.sections[0], layout }], replies: [] });
  const layout = pageLayoutOf({
    option: { ...directionOf('page'), page },
    label: 'Aktuell',
    marked: 'header',
    heights: { 'page:desktop': 300, 'r1:a:desktop': 120, 'r1:a:phone': 180 },
    rounds: [
      {
        number: 1,
        note: '',
        title: 'Kopf',
        plural: 'Alternativen',
        replies: [],
        options: [
          { ...directionOf('a'), page: sectionPage('center') },
          { ...directionOf('b'), page: sectionPage('left') },
        ],
      },
    ],
  });
  const [desktop, , a, aPhone, b] = layout.frames;

  assert.deepEqual(
    layout.rows.map((row) => row.label),
    ['Aktuell', 'Runde 1 · Kopf'],
  );
  assert.deepEqual(
    layout.frames.map((frame) => [frame.selectId, frame.round, frame.optionId]),
    [
      ['page:desktop', null, 'desktop'],
      ['page:phone', null, 'phone'],
      ['r1:a', 1, 'a'],
      ['r1:a', 1, 'a'],
      ['r1:b', 1, 'b'],
      ['r1:b', 1, 'b'],
    ],
  );
  assert.equal(desktop.marked, 'header');
  assert.equal(a.marked, null);
  assert.ok(a.y > desktop.y + desktop.h);
  assert.equal(aPhone.y, a.y);
  assert.ok(b.y > a.y + a.h);
  assert.deepEqual([desktop.h, a.h, aPhone.h], [FRAME_MIN_H, 120, 120]);
  assert.deepEqual([desktop.minH, a.minH], [FRAME_MIN_H, 0]);
});

test('a component alone fits its content: frames take the measured height with no page minimum', () => {
  const option = { ...directionOf('page'), page };
  const alone = pageLayoutOf({
    option,
    idBase: 'component-karte',
    fit: true,
    heights: { 'component-karte:desktop': 140, 'component-karte:phone': 220 },
  });
  const whole = pageLayoutOf({ option, heights: { 'page:desktop': 140, 'page:phone': 220 } });

  assert.deepEqual(
    alone.frames.map((frame) => [frame.w, frame.h, frame.minH]),
    [
      [1280, 140, 0],
      [390, 220, 0],
    ],
  );
  assert.deepEqual(
    whole.frames.map((frame) => [frame.h, frame.minH]),
    [
      [FRAME_MIN_H, FRAME_MIN_H],
      [FRAME_MIN_H, FRAME_MIN_H],
    ],
  );
});

test('a new round pans to its row only once the round count has grown', () => {
  assert.equal(newRoundPanOf({ previous: null, count: 1, rowId: 'round-1' }), null);
  assert.equal(newRoundPanOf({ previous: 1, count: 1, rowId: 'round-1' }), null);
  assert.equal(newRoundPanOf({ previous: 2, count: 1, rowId: 'round-1' }), null);
  assert.equal(newRoundPanOf({ previous: 0, count: 1, rowId: 'round-1' }), 'round-1');
  assert.equal(newRoundPanOf({ previous: 0, count: 1, rowId: null }), null);
  assert.equal(newRoundPanOf({ previous: 0, count: 1, rowId: 'round-1', isMovedByHand: true }), null);
});

test('panning to a row puts its heading at the padding below the top and keeps the zoom', () => {
  const rows = [
    { id: 'page', y: 0 },
    { id: 'round-1', y: 3000 },
  ];
  const shown = { rows, frames: [], bounds: { width: 100, height: 4000 }, zoom: 0.4 };

  assert.equal(rowPanOf(shown, { rowId: 'round-1', scale: 0.4, padding: 72 }), 72 - 1200);
  assert.equal(rowPanOf(shown, { rowId: 'round-2', scale: 0.4, padding: 72 }), null);
});

test('a part shown alone per device gets one frame per device it exists on, each with its own page, from the left', () => {
  const phonePage = { ...page, replies: ['phone'] };
  const desktopPage = { ...page, replies: ['desktop'] };
  const options = {
    option: { ...directionOf('page'), page },
    idBase: 'component-x',
    fit: true,
    heights: { 'component-x:desktop': 80, 'component-x:phone': 64 },
  };

  const phoneOnly = pageLayoutOf({ ...options, devicePages: { phone: phonePage } });
  assert.deepEqual(
    phoneOnly.frames.map((frame) => [frame.id, frame.x, frame.h, frame.page === phonePage]),
    [['component-x:phone', 0, 64, true]],
  );
  assert.equal(phoneOnly.bounds.width, phoneOnly.frames[0].w);

  const both = pageLayoutOf({ ...options, devicePages: { desktop: desktopPage, phone: phonePage } });
  assert.deepEqual(
    both.frames.map((frame) => [frame.device, frame.page]),
    [
      ['desktop', desktopPage],
      ['phone', phonePage],
    ],
  );
  assert.equal(both.bounds.width, both.frames[1].x + both.frames[1].w);
});

test('a collapsed round with one option names it, never "1 Seiten"', () => {
  assert.equal(
    collapsedRoundLabelOf({ number: 1, plural: 'Seiten', options: [{ name: 'Alter Aufbau' }] }),
    'Runde 1 · Alter Aufbau',
  );
  assert.equal(
    collapsedRoundLabelOf({ number: 2, plural: 'Seiten', options: [{ name: 'a' }, { name: 'b' }] }),
    'Runde 2 · 2 Seiten',
  );
});

test('the first frame of an alternative names and recommends it, also when its section exists only on the phone', () => {
  const alternative = { ...directionOf('a'), name: 'A', recommended: true, page };
  const framesOf = (only) =>
    pageLayoutOf({
      option: { ...directionOf('page'), page },
      rounds: [{ number: 1, title: 'Leiste', plural: 'Alternativen', replies: [], only, options: [alternative] }],
    })
      .frames.filter(({ round }) => round === 1)
      .map((frame) => [frame.device, frame.label, frame.recommended]);

  assert.deepEqual(framesOf('phone'), [['phone', 'A', true]]);
  assert.deepEqual(framesOf('desktop'), [['desktop', 'A', true]]);
  assert.deepEqual(framesOf(), [
    ['desktop', 'A', true],
    ['phone', 'Mobil', false],
  ]);
});

test('an alternative of a place on the page is one device screen high, also before it is measured', () => {
  const round = {
    number: 1,
    kind: 'section',
    targetId: 'leiste',
    title: 'Leiste',
    plural: 'Alternativen',
    replies: [],
  };
  const { frames } = pageLayoutOf({
    option: { ...directionOf('page'), page },
    heights: { 'page:desktop': 2400, 'page:phone': 1700 },
    rounds: [{ ...round, options: [{ ...directionOf('a'), inWork: true, page }] }],
  });

  assert.deepEqual(
    frames.filter((frame) => frame.round === 1).map(({ h }) => h),
    [800, 844],
  );
});

test('a page shorter than one screen keeps its height, and a round for the whole page stays full height', () => {
  const heightsOf = (kind, measured) => {
    const { frames } = pageLayoutOf({
      option: { ...directionOf('page'), page },
      heights: Object.fromEntries(
        ['desktop', 'phone'].flatMap((device) =>
          ['r1:a', 'section:leiste:r1:a'].map((id) => [`${id}:${device}`, measured]),
        ),
      ),
      rounds: [
        {
          number: 1,
          kind,
          targetId: kind && 'leiste',
          title: 'Leiste',
          plural: 'Alternativen',
          replies: [],
          options: [{ ...directionOf('a'), page }],
        },
      ],
    });

    return frames.filter((frame) => frame.round === 1).map(({ h, contentH }) => [h, contentH]);
  };

  assert.deepEqual(heightsOf('section', 500), [
    [500, 500],
    [500, 500],
  ]);
  assert.deepEqual(heightsOf('section', 3000), [
    [800, 3000],
    [844, 3000],
  ]);
  assert.deepEqual(heightsOf(undefined, 3000), [
    [3000, 3000],
    [3000, 3000],
  ]);
});

test('the label of a phone frame alone in its row has the room of a desktop frame, beside another frame only its own', () => {
  const labelsOf = (only) => {
    const alternative = { ...directionOf('a'), page };
    const layout = pageLayoutOf({
      option: { ...directionOf('page'), page },
      rounds: [{ number: 1, title: 'Leiste', plural: 'Alternativen', replies: [], only, options: [alternative] }],
    });
    const round = layout.frames.filter((frame) => frame.round === 1).map(({ id }) => id);

    return labelBoxesOf(layout)
      .filter(({ id }) => round.includes(id))
      .map(({ w }) => w);
  };

  assert.deepEqual(labelsOf('phone'), [PAGE_DESKTOP_W]);
  assert.deepEqual(labelsOf(), [PAGE_DESKTOP_W, PAGE_PHONE_W]);
});

test('every round that waits for a pick is told with every option, no round tells nothing', () => {
  const options = [{ name: 'Ufer' }, { name: 'Steg' }];
  assert.equal(openRoundsTextOf([{ number: 2, options }]), 'Runde 2 mit „Ufer“, „Steg“');
  assert.equal(
    openRoundsTextOf([
      { number: 1, of: 'Abschnitt kopf', options },
      { number: 3, options: [] },
      { number: 1, of: 'Komponente marke', options: options.slice(1) },
    ]),
    'Runde 1 (Abschnitt kopf) mit „Ufer“, „Steg“; Runde 1 (Komponente marke) mit „Steg“',
  );
  assert.equal(openRoundsTextOf([{ number: 2, options: [] }]), null);
  assert.equal(openRoundsTextOf([]), null);
});

for (const { name, heights, room } of [
  { name: 'three whole pages', heights: [5_200, 6_400, 4_800], room: 760 },
  {
    name: 'seven whole pages of very unlike heights',
    heights: [900, 21_000, 3_000, 14_500, 700, 9_000, 12_000],
    room: 640,
  },
]) {
  const tallAt = (zoom) =>
    roundsLayoutOf({
      rounds: heights.map((_, index) => ({
        number: index + 1,
        note: '',
        title: 'Seite',
        plural: 'Seiten',
        replies: {},
        options: [optionOf({ ...spacingRound.scales[0], id: 'a' })],
      })),
      current: null,
      expanded: new Set(heights.map((_, index) => index + 1)),
      heights: Object.fromEntries(heights.map((height, index) => [`r${index + 1}:a`, height])),
      zoom,
    });

  test(`a fit over ${name} ends inside the room it has`, () => {
    const layout = tallAt(1);
    assert.deepEqual(layout.frames.map(({ h }) => h).sort(), [...heights].sort());

    const scale = zoomToFitHeight(tallAt, { height: room, max: 0.6 });
    const shown = tallAt(scale).bounds.height * scale;

    assert.ok(shown <= room, `the lowest row ends at ${shown}, the room at ${room}`);
    assert.ok(shown > room - 1, `the fit leaves ${room - shown} of the room empty`);
  });

  test(`zooming by hand goes on smoothly from a fit over ${name}`, () => {
    const fitted = zoomToFitHeight(tallAt, { height: room, max: 0.6 });

    assert.equal(zoomByHandOf({ scale: fitted, factor: 1.25 }), fitted * 1.25);
    assert.equal(zoomByHandOf({ scale: fitted, factor: 1 / 1.25 }), fitted);
  });
}

test('zooming out by hand still ends at 10 %, zooming in at 400 %', () => {
  assert.equal(zoomByHandOf({ scale: 0.11, factor: 0.5 }), 0.1);
  assert.equal(zoomByHandOf({ scale: 3.9, factor: 2 }), 4);
});

test('a round of a component starts at the width the component has, and refits only for measured widths', () => {
  const component = { id: 'x', name: 'X' };
  const option = { ...directionOf('page'), page };
  const known = { 'component-x:desktop:width': 500, 'component-x:phone:width': 200 };
  const layoutOf = (heights) =>
    pageLayoutOf({
      option,
      idBase: 'component-x',
      fit: true,
      component,
      devicePages: { desktop: page, phone: page },
      heights,
      rounds: [
        {
          number: 1,
          title: '',
          note: '',
          kind: 'component',
          targetId: 'x',
          alone: component,
          options: [{ ...directionOf('a'), page, alonePages: { desktop: page, phone: page } }],
        },
      ],
    });
  const widthsOf = ({ frames }) => frames.map(({ w }) => w);
  const view = { moved: false, scale: 1, tx: 0, ty: 0, width: 1000, height: 800 };

  assert.deepEqual(widthsOf(layoutOf(known)), [500, 200, 500, 200]);
  assert.deepEqual(widthsOf(layoutOf({})), [1280, 390, 1280, 390]);
  assert.equal(layoutChangeNeedsFit(layoutOf({}), { ...view, heights: {} }), false);

  const id = layoutOf(known).frames[2].id;
  const wider = { ...known, [`${id}:width`]: 1100 };
  assert.deepEqual(widthsOf(layoutOf(wider)), [500, 200, 1100, 200]);
  assert.equal(layoutChangeNeedsFit(layoutOf(wider), { ...view, heights: wider }), true);
});

const WORK_FRAME = { round: null, optionId: null, x: 10, y: 20, w: 1000, h: 500, contentH: 900 };
const EVERYWHERE = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
const boxOf = (left, top, right, bottom) => ({ left, top, right, bottom });
const words = (...box) => ({ ...boxOf(...box), isPicture: false, isPinned: false });

test('a mark of the work stands at its place in each frame that shows it, and nowhere else', () => {
  const page = { components: [{ id: 'tor', elements: ['hof', 'halle'] }] };
  const frames = [
    { ...WORK_FRAME, page, id: 'page' },
    { ...WORK_FRAME, page, id: 'alone', component: { id: 'tor' } },
    { ...WORK_FRAME, page, id: 'option', round: 2, optionId: 'ruhig' },
    { ...WORK_FRAME, page, id: 'other', round: 2, optionId: 'laut' },
  ];
  const marksOf = (place, { scroll = 0, isPinned = false } = {}) =>
    workMarksOf(
      { frames },
      {
        places: [place],
        rects: [
          { sectionId: 'hof', ...boxOf(0, 0, 1000, 300) },
          { sectionId: 'halle', ...boxOf(0, 300, 400, 700) },
          { sectionId: 'lager', ...boxOf(0, 700, 1000, 900) },
        ].map((rect) => ({ ...rect, frameId: 'page', isPinned, taken: [] })),
        scrolls: { page: scroll },
        scale: 1,
        view: EVERYWHERE,
      },
    ).map(({ frameId, boxes, spot }) => [frameId, boxes.map(({ left, top }) => [left, top]), spot && [spot.x, spot.y]]);
  const section = (id) => ({ id, component: false });
  assert.deepEqual(marksOf(section('halle')), [['page', [[10, 320]], [14, 324]]]);
  assert.deepEqual(marksOf(section('lager')), [], 'below the screen');
  assert.deepEqual(marksOf(section('halle'), { scroll: 350 }), [['page', [[10, 20]], [14, 24]]], 'partly scrolled out');
  assert.deepEqual(marksOf(section('hof'), { scroll: 350 }), [], 'scrolled out');
  assert.deepEqual(marksOf(section('hof'), { scroll: 350, isPinned: true }), [['page', [[10, 20]], [14, 24]]]);
  const whole = ['alone', [], null];
  const both = [
    [10, 20],
    [10, 320],
  ];
  assert.deepEqual(marksOf({ id: 'tor', component: true }), [['page', both, [14, 24]], whole]);
  assert.deepEqual(marksOf({ ...section('ruhig'), drawn: { kind: null, round: 2, option: 'ruhig' } }), [
    ['option', [], null],
  ]);
});

test('the words of a mark stand in their own section and on none of the words of the page', () => {
  const spotOf = ({ taken, scale = 1, scroll = 0, view = EVERYWHERE, box = boxOf(500, 0, 1000, 500) }) =>
    workMarksOf(
      { frames: [{ ...WORK_FRAME, x: 0, y: 0, page: {}, id: 'page' }] },
      {
        places: [{ id: 'rechts', component: false }],
        rects: [{ frameId: 'page', sectionId: 'rechts', isPinned: false, ...box, taken }],
        scrolls: { page: scroll },
        scale,
        view,
      },
    )[0].spot;
  const heading = words(520, 20, 700, 60);
  assert.deepEqual(spotOf({ taken: [] }), { x: 504, y: 4 }, 'beside another section');
  assert.deepEqual(spotOf({ taken: [heading] }), { x: 704, y: 4 }, 'beside the heading');
  assert.deepEqual(spotOf({ taken: [words(500, 0, 960, 60)] }), { x: 504, y: 64 }, 'below a wide heading');
  assert.equal(spotOf({ taken: [words(500, 0, 960, 480)] }), null, 'no room at all');
  assert.equal(spotOf({ taken: [], box: boxOf(500, 0, 560, 500) }), null, 'a section narrower than the words');
  const picture = { ...words(500, 0, 1000, 400), isPicture: true };
  assert.deepEqual(spotOf({ taken: [picture] }), { x: 504, y: 404 }, 'beside a picture');
  assert.deepEqual(spotOf({ taken: [{ ...picture, bottom: 500 }, heading] }), { x: 704, y: 4 }, 'else on it');
  assert.deepEqual(spotOf({ taken: [heading], scale: 0.5 }), { x: 708, y: 8 }, 'as large on screen at every zoom');
  assert.deepEqual(spotOf({ taken: [], view: boxOf(600, 100, 900, 400) }), { x: 604, y: 104 }, 'in view');
  const bar = { ...words(500, 0, 1000, 50), isPinned: true };
  assert.deepEqual(spotOf({ taken: [heading, bar], scroll: 100 }), { x: 504, y: 54 }, 'below a pinned bar');
});
