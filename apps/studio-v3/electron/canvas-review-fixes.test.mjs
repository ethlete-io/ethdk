import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  draftAtOf,
  draftHeldBy,
  drawingDetailOf,
  openPinsOf,
  pinPlaceOf,
  pinsOnCanvasOf,
  pinTargetOf,
  layoutChangeNeedsFit,
  resizeNeedsFit,
  revealShiftOf,
  viewNeedsFit,
} from '../src/app/canvas-layout.ts';

const frame = (id, x, y, w = 100, h = 100) => ({ id, selectId: id, x, y, w, h });
const layoutOf = (...frames) => ({ rows: [], frames, bounds: { width: 500, height: 500 }, zoom: 1 });
const view = (tx, ty) => ({ scale: 1, tx, ty, width: 200, height: 200 });
const section = (id, html = '<section></section>') => ({ id, name: id, purpose: id, html, css: '', why: '' });
const pageOf = (...sections) => ({ sections, replies: [] });

test('a panned view that shows no frame of the new layout needs a fit, one that still shows one does not', () => {
  const layout = layoutOf(frame('f', 0, 0));

  assert.equal(viewNeedsFit(layout, view(-900, -900)), true);
  assert.equal(viewNeedsFit(layout, view(10, 10)), false);
  assert.equal(viewNeedsFit(layoutOf(), view(-900, -900)), false);
});
test('narrowing the window after a pan refits once the panned view shows no frame', () => {
  const layout = layoutOf(frame('phone', 600, 0));
  const wide = { scale: 1, tx: 0, ty: 0, width: 800, height: 400 };
  const narrow = { ...wide, width: 500 };

  assert.equal(resizeNeedsFit(layout, { moved: true, ...wide }), false);
  assert.equal(resizeNeedsFit(layout, { moved: true, ...narrow }), true);
  assert.equal(resizeNeedsFit(layout, { moved: false, ...wide }), true);
});
test('a placeholder round replaced by wider variants refits a view never moved by hand, and keeps a moved one', () => {
  const placeholder = { ...layoutOf(frame('plant', 0, 0, 400)), bounds: { width: 400, height: 300 } };
  const variants = {
    ...layoutOf(frame('a', 0, 0, 400), frame('b', 500, 0, 400), frame('c', 1000, 0, 400)),
    bounds: { width: 1400, height: 300 },
  };
  const fitted = { scale: 1.5, tx: 50, ty: 0, width: 700, height: 600 };

  assert.equal(layoutChangeNeedsFit(placeholder, { moved: false, ...fitted }), false);
  assert.equal(layoutChangeNeedsFit(variants, { moved: false, ...fitted }), true);
  assert.equal(layoutChangeNeedsFit(variants, { moved: true, ...fitted }), false);
});
test('a placeholder frame shows only the agent step inside, not the state its chip shows', () => {
  assert.equal(drawingDetailOf('Wird geplant'), '');
  assert.equal(drawingDetailOf('Wird gezeichnet\nSchreibt laut.html'), 'Schreibt laut.html');
});
test('the comment editor is dropped when its frame left the canvas', () => {
  const layout = layoutOf(frame('card-round', 0, 0));

  assert.equal(draftHeldBy(layout, { frameId: 'button-round', at: { x: 5, y: 5 } }), false);
  assert.equal(draftHeldBy(layout, { frameId: 'card-round', at: { x: 5, y: 5 } }), true);
  assert.equal(draftHeldBy(layout, { frameId: null, at: { x: 500, y: 5 } }), false);
});
test('the comment editor is dropped when the section it was opened on is gone', () => {
  const page = pageOf(section('hero'), section('newsletter'));
  const held = { ...frame('f', 0, 0), round: null, page };
  const gone = { ...held, page: pageOf(section('hero')) };
  const draft = { frameId: 'f', at: { x: 5, y: 5 }, sectionId: 'newsletter' };

  assert.equal(draftHeldBy(layoutOf(held), draft), true);
  assert.equal(draftHeldBy(layoutOf(gone), draft), false);
});
test('a pin follows its section when a taller section above is adopted', () => {
  const before = pageOf(section('hero', '<h1>kurz</h1>'), section('newsletter'));
  const taller = pageOf(section('hero', '<h1>lang</h1><ul><li>1</li><li>2</li><li>3</li></ul>'), section('newsletter'));
  const place = pinPlaceOf({ frame: { w: 400, page: before }, partId: null, sectionId: 'newsletter', sectionY: 30 });
  const pin = {
    id: 'p',
    step: 's',
    round: null,
    option: 'o',
    adoptedRound: null,
    x: 10,
    y: 530,
    text: 't',
    sentAt: 'x',
    ...place,
  };
  const layoutOf = (page) => ({
    rows: [],
    bounds: { width: 400, height: 2000 },
    zoom: 1,
    frames: [
      {
        id: 'f',
        round: null,
        optionId: 'o',
        adoptedRound: null,
        device: 'desktop',
        kind: null,
        targetId: null,
        x: 0,
        y: 0,
        w: 400,
        h: 2000,
        page,
      },
    ],
  });
  const at = (page, top) => pinsOnCanvasOf(layoutOf(page), { pins: [pin], sectionTops: { f: { newsletter: top } } });

  assert.equal(at(before, 500)[0].y, 530);
  assert.equal(at(taller, 900)[0].y, 930);
  assert.equal(pinsOnCanvasOf(layoutOf(taller), { pins: [pin] })[0].y, 530);
  assert.equal(pinsOnCanvasOf(layoutOf(pageOf(section('hero'))), { pins: [pin] }).length, 0);
});
test('a comment draft follows its section like a placed pin', () => {
  const layout = layoutOf({ ...frame('f', 40, 100, 400, 2000) });
  const draft = { frame: { id: 'f' }, x: 10, y: 530, sectionId: 'newsletter', sectionY: 30 };
  const at = (top) => draftAtOf(layout, { ...draft, sectionTops: top === undefined ? {} : { f: { newsletter: top } } });

  assert.deepEqual(at(500), { x: 50, y: 630 });
  assert.deepEqual(at(900), { x: 50, y: 1030 });
  assert.deepEqual(at(undefined), { x: 50, y: 630 });
  assert.equal(draftAtOf(layoutOf(), draft), null);
});
test('a button pin is answered by the part round, not by a round of its section', () => {
  const page = pageOf(section('hero', '<studio-part ref="primary-button">Los</studio-part>'));
  const pin = {
    id: 'p',
    step: 'startseite',
    round: null,
    option: 'x',
    x: 0,
    y: 0,
    text: 't',
    sentAt: 'x',
    afterRound: 1,
    ...pinPlaceOf({ frame: { w: 400, page }, partId: 'primary-button', sectionId: 'hero' }),
  };

  assert.deepEqual(pinTargetOf(pin), { kind: 'part', id: 'primary-button' });
  assert.equal(
    openPinsOf([pin], { step: 'startseite', rounds: [{ kind: 'section', targetId: 'hero', number: 2 }] }).length,
    1,
  );
  assert.equal(
    openPinsOf([pin], { step: 'startseite', rounds: [{ kind: 'part', targetId: 'primary-button', number: 2 }] }).length,
    0,
  );
});
test('a usage jump pans to the box that shows in the view, also horizontally, not to the desktop copy', () => {
  const viewport = { left: 0, right: 400, top: 0, bottom: 600 };
  const desktopAbove = { left: -1500, right: -500, top: 100, bottom: 400 };
  const mobileBelow = { left: 50, right: 250, top: 900, bottom: 1200 };

  assert.deepEqual(revealShiftOf({ viewport, boxes: [desktopAbove, mobileBelow], padding: 72 }), { dx: 0, dy: -828 });
  assert.deepEqual(
    revealShiftOf({ viewport, boxes: [{ left: 500, right: 700, top: 10, bottom: 50 }], padding: 72 })?.dx,
    -372,
  );
  assert.equal(revealShiftOf({ viewport, boxes: [], padding: 72 }), null);
});
test('a box wider or higher than the view is aligned at its left or top edge', () => {
  const viewport = { left: 320, right: 1120, top: 50, bottom: 650 };
  const pan = (box) => revealShiftOf({ viewport, boxes: [box], padding: 72 });

  assert.deepEqual(pan({ left: 500, right: 2000, top: 400, bottom: 500 }), { dx: -108, dy: -278 });
  assert.deepEqual(pan({ left: -296, right: 1204, top: 400, bottom: 500 }), { dx: 688, dy: -278 });
  assert.deepEqual(pan({ left: 500, right: 700, top: -300, bottom: 900 }), { dx: 0, dy: 422 });
  assert.deepEqual(pan({ left: 900, right: 1300, top: 400, bottom: 500 }), { dx: -252, dy: -278 });
});
test('after an adopt the view pans only when the adopted section is out of view above or below', () => {
  const viewport = { left: 0, right: 800, top: 0, bottom: 796 };
  const hidden = { left: 72, right: 530, top: -292, bottom: -207 };
  const shown = { left: 72, right: 530, top: 200, bottom: 300 };
  const options = { viewport, padding: 72, onlyIfHidden: true };

  assert.deepEqual(revealShiftOf({ ...options, boxes: [hidden] }), { dx: 0, dy: 364 });
  assert.equal(revealShiftOf({ ...options, boxes: [shown] }), null);
  assert.equal(revealShiftOf({ ...options, boxes: [{ ...shown, top: 790, bottom: 900 }] })?.dy, -718);
});
test('a pin on a part round follows its section when the section moves', () => {
  const page = pageOf(section('hero'), section('newsletter'));
  const frameOf = { w: 400, round: 1, kind: 'part', targetId: 'primary-button', page };
  const place = pinPlaceOf({ frame: frameOf, partId: 'primary-button', sectionId: 'newsletter', sectionY: 30.4 });
  assert.equal(place.sectionY, 30.4);
  const pin = { id: 'p', step: 's', round: 1, option: 'a', x: 10, y: 530, text: 't', sentAt: 'x', ...place };
  const layout = {
    ...layoutOf(),
    frames: [
      {
        id: 'f',
        round: 1,
        optionId: 'a',
        device: 'desktop',
        kind: 'part',
        targetId: 'primary-button',
        x: 0,
        y: 0,
        w: 400,
        h: 2000,
        page,
      },
    ],
  };
  const at = (top) =>
    pinsOnCanvasOf(layout, {
      pins: [pin],
      parts: [{ id: 'primary-button', kind: 'button', usedBy: [{ sectionId: 'newsletter' }] }],
      sectionTops: { f: { newsletter: top } },
    });

  assert.equal(at(500)[0].y, 530.4);
  assert.equal(at(900)[0].y, 930.4);
});
