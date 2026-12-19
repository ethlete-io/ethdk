import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commentOf, messageWithCommentsOf } from './comments.mjs';
import { answeredTargetOf, explorerOf, markedPartOf, pendingPartsOf } from '../src/app/explorer-tree.ts';
import {
  innermostPartOf,
  pinAnchorHeld,
  pinLabelOf,
  pinPlaceOf,
  pinsOnCanvasOf,
  visibleRectOf,
} from '../src/app/canvas-layout.ts';

const button = {
  id: 'primary-button',
  name: 'Hauptbutton',
  kind: 'button',
  appearance: {},
  usedBy: [{ sectionId: 'hero' }],
};
const unused = { id: 'old-card', kind: 'card', appearance: {}, usedBy: [] };
const roundOf = (partId, number = 1) => ({ partId, number, note: '', replies: [], alternatives: [] });
const section = (id) => ({
  id,
  name: id === 'hero' ? 'Bühne' : id,
  purpose: id,
  html: `<section>${id}</section>`,
  css: '',
  why: '',
});
const page = (...ids) => ({ sections: ids.map(section), replies: [] });
const results = { page: page('hero'), walk: { current: null, done: { hero: 'kept' } } };

test('the explorer lists a part with an open round under the page, by its German name', () => {
  const tree = explorerOf('startseite', { ...results, parts: [button], partRounds: [roundOf('primary-button')] });
  const sections = tree[2].nodes[0].sections;

  assert.deepEqual(
    sections.map((entry) => [entry.id, entry.name]),
    [
      ['hero', 'Bühne'],
      ['part:primary-button', 'Hauptbutton'],
    ],
  );
});

test('a part without uses is not listed and never auto-previewed', () => {
  const rounds = [roundOf('primary-button'), roundOf('old-card')];

  assert.deepEqual(
    pendingPartsOf([button, unused], rounds).map((part) => part.id),
    ['primary-button'],
  );
  assert.equal(markedPartOf(rounds, { parts: [button, unused] }), 'primary-button');
  assert.equal(markedPartOf([roundOf('old-card')], { parts: [button, unused] }), null);
});

test('a picked part with an open round is the marked one', () => {
  const card = { id: 'tile', kind: 'card', appearance: {}, usedBy: [{ sectionId: 'hero' }] };
  const rounds = [roundOf('primary-button'), roundOf('tile')];

  assert.equal(markedPartOf(rounds, { parts: [button, card], picked: 'primary-button' }), 'primary-button');
  assert.equal(markedPartOf(rounds, { parts: [button, card], picked: 'gone' }), 'tile');
});

test('the target an agent reply just answered is the newest round the previous list lacked', () => {
  const before = [{ kind: 'section', targetId: 'hero', number: 1 }];
  const after = [...before, { kind: 'part', targetId: 'primary-button', number: 1 }];

  assert.deepEqual(answeredTargetOf(before, after), after[1]);
  assert.equal(answeredTargetOf(after, after), null);
});

const frame = (sections) => ({ round: null, page: page(...sections) });

test('a pin whose section left the page has lost its anchor, a moved section keeps it', () => {
  const pin = { sectionId: 'hero' };

  assert.equal(pinAnchorHeld(frame(['header', 'hero']), { pin: pin, parts: [] }), true);
  assert.equal(pinAnchorHeld(frame(['header']), { pin: pin, parts: [] }), false);
  assert.equal(pinAnchorHeld(frame(['hero', 'header']), { pin: pin, parts: [] }), true);
});

test('a part pin needs the part instance in its section', () => {
  const pin = { sectionId: 'hero', partId: 'primary-button' };
  const dropped = { ...button, usedBy: [{ sectionId: 'newsletter' }] };

  assert.equal(pinAnchorHeld(frame(['hero']), { pin: pin, parts: [button] }), true);
  assert.equal(pinAnchorHeld(frame(['hero']), { pin: pin, parts: [dropped] }), false);
  assert.equal(pinAnchorHeld(frame(['hero']), { pin: pin, parts: [] }), false);
});

test('a pin on a round frame is not re-anchored', () => {
  assert.equal(pinAnchorHeld({ round: 1, page: page('card') }, { pin: { sectionId: 'hero' }, parts: [] }), true);
});

test('the canvas leaves out a pin whose anchor is gone', () => {
  const layoutFrame = {
    id: 'page:desktop',
    round: null,
    optionId: 'desktop',
    adoptedRound: null,
    device: 'desktop',
    kind: null,
    targetId: null,
    parts: null,
    page: page('header'),
    x: 0,
    y: 0,
    w: 1280,
    h: 900,
  };
  const pin = {
    id: 'p',
    step: 'startseite',
    round: null,
    option: 'desktop',
    sectionId: 'hero',
    x: 10,
    y: 10,
    text: 't',
    sentAt: null,
  };
  const layout = { rows: [], frames: [layoutFrame], bounds: { width: 1280, height: 900 }, zoom: 1 };

  assert.equal(pinsOnCanvasOf(layout, { pins: [pin] }).length, 0);
  assert.equal(
    pinsOnCanvasOf({ ...layout, frames: [{ ...layoutFrame, page: page('hero') }] }, { pins: [pin] }).length,
    1,
  );
});

test('a new pin on the current page records its offset inside the section', () => {
  const place = pinPlaceOf({
    frame: { w: 1280, round: null, page: page('header', 'hero') },
    partId: null,
    sectionId: 'hero',
    sectionY: 41.6,
  });

  assert.equal(place.sectionY, 41.6);
  assert.equal(commentOf(minimalComment({ sectionId: 'hero', sectionY: 42 })).sectionY, 42);
  assert.equal('sectionY' in commentOf(minimalComment({ sectionY: 42 })), false);
  assert.equal('sectionY' in commentOf(minimalComment({ sectionId: 'hero', sectionY: 'x' })), false);
});

const minimalComment = (extra) => ({
  id: 'c1',
  step: 'startseite',
  round: null,
  option: 'desktop',
  optionName: 'Desktop',
  x: 1,
  y: 1,
  text: 'ruhiger',
  ...extra,
});

test('a card clipped by its row does not claim the visible gutter', () => {
  const row = { left: 100, right: 300, top: 0, bottom: 200 };
  const card = { left: 250, right: 450, top: 10, bottom: 190 };
  const gutter = { x: 350, y: 100 };
  const hits = [
    { partId: 'card', rect: visibleRectOf(card, [row]) },
    { partId: 'section', rect: { left: 0, right: 500, top: 0, bottom: 200 } },
  ];

  assert.equal(innermostPartOf([{ partId: 'card', rect: card }], gutter), 'card');
  assert.equal(innermostPartOf(hits, gutter), 'section');
  assert.equal(innermostPartOf(hits, { x: 280, y: 100 }), 'card');
});

test('the pin form and the sent message name the part', () => {
  const label = pinLabelOf({ frame: 'Desktop', section: 'Bühne', part: 'Hauptbutton' });

  assert.equal(label, 'Desktop · Bühne · Hauptbutton');
  assert.equal(pinLabelOf({ frame: 'Desktop', section: 'Bühne', part: null }), 'Desktop · Bühne');
  assert.match(
    messageWithCommentsOf('', [commentOf(minimalComment({ section: 'Bühne · Hauptbutton' }))]),
    /Bereich Bühne · Hauptbutton/,
  );
});
