import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  coversOf,
  draftAtOf,
  editDraftAtOf,
  pageLayoutOf,
  pageVariantsLayoutOf,
  pinsOnCanvasOf,
  scrollMaxOf,
  scrollStoreWith,
  scrollsOfScope,
  scrollToSectionOf,
  wheelOutcomeOf,
} from '../src/app/canvas-layout.ts';
import { zoomKeyOf } from '../src/app/view-key.ts';

const page = JSON.parse(readFileSync(new URL('./fixtures/page.json', import.meta.url), 'utf8'));
const optionOf = (id) => ({
  id,
  name: id,
  why: '',
  recommended: false,
  direction: { id, name: id, why: '', recommended: false, colors: {}, fonts: {}, radius: '', sample: {} },
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
  logo: null,
  page,
});

const TEETIME_MEASURED = { 'page:desktop': 1412, 'page:phone': 2523 };

test('on the TeeTime start page the phone frame is one phone screen high', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const [desktop, phone] = layout.frames;

  assert.equal(desktop.h, 1412);
  assert.equal(phone.h, 844);
  assert.equal(layout.bounds.height, desktop.y + desktop.h);
});

test('the phone frame keeps its measured content height as the room to scroll', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const [desktop, phone] = layout.frames;

  assert.equal(scrollMaxOf(desktop), 0);
  assert.equal(scrollMaxOf(phone), 2523 - 844);
});

test('a phone frame shorter than a phone screen keeps its own height and does not scroll', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: { 'page:desktop': 2000, 'page:phone': 600 } });
  const phone = layout.frames[1];

  assert.equal(phone.h, 600);
  assert.equal(scrollMaxOf(phone), 0);
});

test('a round pair is as tall as its own content, the phone is not capped to the desktop', () => {
  const layout = pageLayoutOf({
    option: optionOf('page'),
    heights: { ...TEETIME_MEASURED, 'r1:a:desktop': 300, 'r1:a:phone': 700 },
    rounds: [{ number: 1, note: '', title: 'Kopf', plural: 'Alternativen', replies: [], options: [optionOf('a')] }],
  });
  const [, , desktop, phone] = layout.frames;

  assert.deepEqual([desktop.h, phone.h], [300, 700]);
});

const TEST4_LAYOUTS_MEASURED = {
  'r1:kinosaal:desktop': 3131,
  'r1:kinosaal:phone': 2548,
  'r1:seitenleiste:desktop': 3419,
  'r1:seitenleiste:phone': 3237,
  'r1:zwei-spalten:desktop': 3437,
  'r1:zwei-spalten:phone': 5808,
};

test('on the test-4 start-page layouts every phone frame is at most one phone screen high and scrolls the rest', () => {
  const layout = pageVariantsLayoutOf({
    rounds: [
      {
        number: 1,
        note: '',
        title: 'Startseite',
        plural: 'Seitenaufbauten',
        replies: [],
        options: ['kinosaal', 'seitenleiste', 'zwei-spalten'].map(optionOf),
      },
    ],
    heights: TEST4_LAYOUTS_MEASURED,
  });
  const frameOf = (id) => layout.frames.find((frame) => frame.id === id);

  for (const id of ['kinosaal', 'seitenleiste', 'zwei-spalten']) {
    const desktop = frameOf(`r1:${id}:desktop`);
    const phone = frameOf(`r1:${id}:phone`);
    assert.ok(phone.h <= 844, `${id}: phone ${phone.h} is taller than a phone screen`);
    assert.equal(phone.y, desktop.y);
  }
  const phone = frameOf('r1:zwei-spalten:phone');
  assert.equal(phone.h, 844);
  assert.equal(scrollMaxOf(phone), 5808 - 844);
  assert.equal(frameOf('r1:kinosaal:phone').h, 844);
});

test('jumping to a hidden section puts its top at the top of the phone frame, never past its end', () => {
  const { frames } = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = frames[1];
  const at = { offset: 0, height: 300, coverTop: 0, coverBottom: 0 };

  assert.equal(scrollToSectionOf(phone, { ...at, top: 944 }), 944);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 100, offset: 1200 }), 100);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 5, offset: 1200 }), 5);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 2400, height: 123 }), 1679);
});

test('jumping to a section that is fully visible leaves the phone frame where it is', () => {
  const { frames } = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = frames[1];
  const at = { offset: 0, height: 300, coverTop: 0, coverBottom: 0 };

  assert.equal(scrollToSectionOf(phone, { ...at, top: 100 }), 0);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 544 }), 0, 'its end is the end of the frame');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 545 }), 545, 'one unit below the end of the frame');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 1200, offset: 1000 }), 1000);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 999, offset: 1000 }), 999, 'one unit above the top of the frame');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 1000.4, offset: 1001 }), 1001, 'less than one unit is no reason');
});

test('a header and a bottom bar over the page take their room from the phone frame', () => {
  const { frames } = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = frames[1];
  const at = { offset: 0, height: 300, coverTop: 72, coverBottom: 60 };

  assert.equal(scrollToSectionOf(phone, { ...at, top: 72 }), 0);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 484 }), 0, 'its end is the top of the bar');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 500 }), 428, 'its end is under the bar');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 1050, offset: 1000 }), 978, 'its top is under the header');
  assert.equal(scrollToSectionOf(phone, { ...at, top: 40, offset: 1000 }), 0);
});

test('only bars at the edges of the screen cover it, one below the other', () => {
  const screen = { width: 390, height: 844 };
  const header = { top: 0, height: 72, width: 390 };
  const bar = { top: 784, height: 60, width: 390 };

  assert.deepEqual(coversOf([], screen), { coverTop: 0, coverBottom: 0 });
  assert.deepEqual(coversOf([bar, header], screen), { coverTop: 72, coverBottom: 60 });
  assert.deepEqual(
    coversOf(
      [
        { ...header, top: 40 },
        { ...header, height: 40 },
      ],
      screen,
    ),
    {
      coverTop: 112,
      coverBottom: 0,
    },
  );
  assert.deepEqual(coversOf([{ top: 12, height: 56, width: 366 }], screen), { coverTop: 68, coverBottom: 0 });
  for (const other of [
    { top: 770, height: 56, width: 56 },
    { top: 0, height: 844, width: 390 },
    { top: 300, height: 80, width: 390 },
    { top: -72, height: 72, width: 390 },
    { top: 844, height: 300, width: 390 },
  ]) {
    assert.deepEqual(coversOf([other], screen), { coverTop: 0, coverBottom: 0 }, JSON.stringify(other));
  }
});

test('a section higher than the free room starts right below the header', () => {
  const { frames } = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = frames[1];
  const at = { offset: 700, height: 900, coverTop: 72, coverBottom: 60 };

  assert.equal(scrollToSectionOf(phone, { ...at, top: 600 }), 528);
  assert.equal(scrollToSectionOf(phone, { ...at, top: 772 }), 700);
});

test('a pin on the scrolled phone frame moves with the content and hides once scrolled out', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = layout.frames[1];
  const pins = [
    { id: 'k1', step: 'startseite', round: null, option: 'phone', x: 10, y: 1500, text: 'Größer', sentAt: null },
  ];

  assert.deepEqual(
    pinsOnCanvasOf(layout, { pins, scrolls: { [phone.id]: 1111 } }).map((pin) => pin.y),
    [phone.y + 389],
  );
  assert.deepEqual(pinsOnCanvasOf(layout, { pins, scrolls: {} }), []);
});

test('a pin on a section follows the section through the phone frame scroll', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = layout.frames[1];
  const sectionId = page.sections[0].id;
  const pins = [
    {
      id: 'k1',
      step: 'startseite',
      round: null,
      option: 'phone',
      x: 10,
      y: 0,
      sectionId,
      sectionY: 20,
      text: 'x',
      sentAt: null,
    },
  ];
  const sectionTops = { [phone.id]: { [sectionId]: 1200 } };

  assert.deepEqual(
    pinsOnCanvasOf(layout, { pins, sectionTops, scrolls: { [phone.id]: 1100 } }).map((pin) => pin.y),
    [phone.y + 120],
  );
});

test('a comment draft on the scrolled phone frame sits where its content is shown', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = layout.frames[1];
  const at = draftAtOf(layout, { frame: phone, x: 5, y: 1300, scrolls: { [phone.id]: 1000 } });

  assert.deepEqual(at, { x: phone.x + 5, y: phone.y + 300 });
});

const layoutOfPage = () => pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });

test('a horizontal swipe over a scrollable phone frame pans the canvas and scrolls nothing', () => {
  const layout = layoutOfPage();
  const phone = layout.frames[1];
  const outcome = wheelOutcomeOf(layout, {
    point: { x: phone.x + 50, y: phone.y + 50 },
    ctrl: false,
    deltaX: 40,
    deltaY: 0,
    scale: 1,
    scrolls: {},
  });

  assert.equal(outcome.pan, -40);
  assert.equal(outcome.scroll, null);
});

test('a plain wheel over a phone frame that cannot scroll zooms the canvas', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: { 'page:desktop': 2000, 'page:phone': 600 } });
  const phone = layout.frames[1];
  const outcome = wheelOutcomeOf(layout, {
    point: { x: phone.x + 50, y: phone.y + 50 },
    ctrl: false,
    deltaX: 0,
    deltaY: 100,
    scale: 1,
    scrolls: {},
  });

  assert.equal(outcome.scroll, null);
  assert.equal(outcome.zoom, 100);
});

test('phone scroll offsets are kept per product and page', () => {
  const store = scrollStoreWith({}, { scope: 'product-a:startseite', offsets: { 'page:phone': 700 } });

  assert.deepEqual(scrollsOfScope(store, 'product-a:startseite'), { 'page:phone': 700 });
  assert.deepEqual(scrollsOfScope(store, 'product-b:startseite'), {});
  assert.deepEqual(scrollsOfScope(store, 'product-a:other'), {});
});

test('an open comment editor stays at its pin edge when the pin scrolls out of the phone frame', () => {
  const layout = layoutOfPage();
  const phone = layout.frames[1];
  const pins = [
    { id: 'k1', step: 'startseite', round: null, option: 'phone', x: 10, y: 1500, text: 'x', sentAt: null },
  ];
  const at = editDraftAtOf(layout, { editId: 'k1', at: { x: 0, y: 0 }, pins, scrolls: {} });

  assert.deepEqual(at, { x: phone.x + 10, y: phone.y + phone.h });
});

test('a legacy pin with only an absolute y below a shortened page is clamped to the content bottom', () => {
  const layout = layoutOfPage();
  const phone = layout.frames[1];
  const pins = [
    { id: 'k1', step: 'startseite', round: null, option: 'phone', x: 10, y: 5000, text: 'x', sentAt: null },
  ];
  const shown = pinsOnCanvasOf(layout, { pins, scrolls: { [phone.id]: 1679 } });

  assert.deepEqual(
    shown.map((pin) => pin.y),
    [phone.y + phone.h],
  );
});

test('an open comment editor whose pin scrolled out of the top keeps the whole pin inside the frame', () => {
  const layout = layoutOfPage();
  const phone = layout.frames[1];
  const pins = [{ id: 'k1', step: 'startseite', round: null, option: 'phone', x: 10, y: 100, text: 'x', sentAt: null }];
  const at = editDraftAtOf(layout, {
    editId: 'k1',
    at: { x: 0, y: 0 },
    pins,
    scrolls: { [phone.id]: 500 },
    pinHeight: 28,
  });

  assert.deepEqual(at, { x: phone.x + 10, y: phone.y + 28 });
});

test('a new comment draft whose point scrolled out of the top keeps the whole pin inside the frame', () => {
  const layout = layoutOfPage();
  const phone = layout.frames[1];
  const at = draftAtOf(layout, { frame: phone, x: 5, y: 100, scrolls: { [phone.id]: 500 }, pinHeight: 28 });

  assert.deepEqual(at, { x: phone.x + 5, y: phone.y + 28 });
});

test('the phone frame of a further page keeps its own scroll, apart from the start page next to it', () => {
  const startScope = zoomKeyOf({ productId: 'tee', step: 'startseite', pageId: 'start' });
  const furtherScope = zoomKeyOf({ productId: 'tee', step: 'startseite', pageId: 'bibliothek' });
  const scrolled = scrollStoreWith({}, { scope: startScope, offsets: { 'page:phone': 900 } });

  assert.notEqual(startScope, furtherScope);
  assert.deepEqual(scrollsOfScope(scrolled, furtherScope), {});
  assert.deepEqual(scrollsOfScope(scrolled, startScope), { 'page:phone': 900 });
});
