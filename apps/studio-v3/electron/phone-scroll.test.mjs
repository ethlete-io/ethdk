import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { draftAtOf, pageLayoutOf, pinsOnCanvasOf, scrollMaxOf, scrollToSectionOf } from '../src/app/figma-layout.ts';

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

test('on the TeeTime start page the phone frame is no taller than the desktop frame beside it', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const [desktop, phone] = layout.frames;

  assert.equal(desktop.h, 1412);
  assert.ok(phone.h <= desktop.h, `phone ${phone.h} is taller than desktop ${desktop.h}`);
  assert.equal(layout.bounds.height, desktop.y + desktop.h);
});

test('the phone frame keeps its measured content height as the room to scroll', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const [desktop, phone] = layout.frames;

  assert.equal(scrollMaxOf(desktop), 0);
  assert.equal(scrollMaxOf(phone), 2523 - 1412);
});

test('a phone frame shorter than the desktop keeps its own height and does not scroll', () => {
  const layout = pageLayoutOf({ option: optionOf('page'), heights: { 'page:desktop': 2000, 'page:phone': 900 } });
  const phone = layout.frames[1];

  assert.equal(phone.h, 900);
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

test('jumping to a section scrolls the phone frame to it and never past its end', () => {
  const { frames } = pageLayoutOf({ option: optionOf('page'), heights: TEETIME_MEASURED });
  const phone = frames[1];

  assert.equal(scrollToSectionOf(phone, 944), 928);
  assert.equal(scrollToSectionOf(phone, 100), 84);
  assert.equal(scrollToSectionOf(phone, 5), 0);
  assert.equal(scrollToSectionOf(phone, 2400), 1111);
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
