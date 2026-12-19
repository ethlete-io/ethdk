import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import {
  draftAtOf,
  draftHeldBy,
  observeBorderBoxes,
  openPinsOf,
  pinPlaceOf,
  pinsOnCanvasOf,
  pinTargetOf,
  resizeNeedsFit,
  revealShiftOf,
  sectionTopInFrameOf,
  selectionHeldBy,
  viewNeedsFit,
} from '../src/app/canvas-layout.ts';

const frame = (id, x, y, w = 100, h = 100) => ({ id, selectId: id, x, y, w, h });
const layoutOf = (...frames) => ({ rows: [], frames, bounds: { width: 500, height: 500 }, zoom: 1 });
const view = (tx, ty) => ({ scale: 1, tx, ty, width: 200, height: 200 });
const section = (id, html = '<section></section>') => ({ id, name: id, purpose: id, html, css: '', why: '' });
const pageOf = (...sections) => ({ sections, replies: [] });

test('a selection made in one step is not held in the next step although a frame has its id', () => {
  const layout = layoutOf(frame('r1:a', 0, 0));
  const selection = { id: 'r1:a', label: 'A', step: 'farben' };

  assert.equal(selectionHeldBy(layout, { selection, step: 'farben' }), true);
  assert.equal(selectionHeldBy(layout, { selection, step: 'schrift' }), false);
});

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

test('a draft at 400% zoom keeps the clicked point: its section offset stays fractional', () => {
  const page = pageOf(section('hero'), section('newsletter'));
  const frameOf = { id: 'f', x: 0, y: 0, w: 400, h: 2000, round: null, page };
  const place = pinPlaceOf({ frame: frameOf, partId: null, sectionId: 'newsletter', sectionY: 10.4 });
  const at = draftAtOf(layoutOf(frameOf), {
    frame: frameOf,
    x: 10,
    y: 0,
    sectionId: 'newsletter',
    sectionY: place.sectionY,
    sectionTops: { f: { newsletter: 500 } },
  });

  assert.equal(at.y, 510.4);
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

test('a button pin on the walk is answered by the section round, outside the walk by the part', () => {
  const page = pageOf(section('hero', '<studio-part ref="primary-button">Los</studio-part>'));
  const at = (walking) => pinPlaceOf({ frame: { w: 400, page }, partId: 'primary-button', sectionId: 'hero', walking });
  const pin = (walking) => ({
    id: 'p',
    step: 'startseite',
    round: null,
    option: 'x',
    x: 0,
    y: 0,
    text: 't',
    sentAt: 'x',
    afterRound: 1,
    ...at(walking),
  });
  const rounds = [{ kind: 'section', targetId: 'hero', number: 2 }];

  assert.deepEqual(pinTargetOf(pin(true)), { kind: 'section', id: 'hero' });
  assert.deepEqual(pinTargetOf(pin(false)), { kind: 'part', id: 'primary-button' });
  assert.equal(openPinsOf([pin(true)], { step: 'startseite', rounds }).length, 0);
  assert.equal(openPinsOf([pin(false)], { step: 'startseite', rounds }).length, 1);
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

test('a section round keeps recording no offset: its section id is the round target', () => {
  const place = pinPlaceOf({
    frame: { w: 400, round: 1, kind: 'section', targetId: 'hero', page: pageOf(section('hero')) },
    partId: null,
    sectionId: 'hero',
    sectionY: 30,
  });
  assert.equal('sectionY' in place, false);
});

test('a measured section top counts from the frame border, so a pin lands on the clicked pixel', () => {
  for (const scale of [1, 0.5, 2]) {
    const border = 1;
    const frameOuter = 40;
    const site = frameOuter + border * scale;
    const section = site + 300 * scale;
    const click = section + 31 * scale;
    const clickedInFrame = (click - frameOuter) / scale;
    const sectionY = (click - section) / scale;
    const top = sectionTopInFrameOf({ section, site, scale, border });

    assert.equal(top + sectionY, clickedInFrame);
  }
});

test('padding on the section box above a pin re-measures the section tops, so the pin follows', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<div style="display:flex;flex-direction:column;min-height:600px">' +
        '<div id="header" style="display:flex;flex-direction:column"><header style="height:29px"></header></div>' +
        '<div id="newsletter" style="height:105px"></div>' +
        '</div>',
    );
    const tops = await page.evaluate(async (source) => {
      const observe = new Function(`return (${source})`)();
      const header = document.getElementById('header');
      const newsletter = document.getElementById('newsletter');
      const measured = [];
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      observe([header, newsletter], () => measured.push(newsletter.getBoundingClientRect().top));
      await frame();
      header.style.paddingBottom = '150px';
      await frame();

      return { measured, now: newsletter.getBoundingClientRect().top };
    }, observeBorderBoxes.toString());

    assert.equal(tops.measured.at(-1), tops.now);
  } finally {
    await browser.close();
  }
});
