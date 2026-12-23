import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adoptTargetOf,
  openPinsOf,
  pinPlaceOf,
  pageLayoutOf,
  pinsOnCanvasOf,
  roundIdsOf,
  roundsLayoutOf,
  selectionHeldBy,
} from '../src/app/canvas-layout.ts';
import { partNameOf } from '../src/app/explorer-tree.ts';
import { freePageOf } from './page.mjs';
import { usedByOf } from './parts.mjs';
import { newestRoundIn } from './product-state.mjs';

const option = (id) => ({
  id,
  name: id,
  recommended: false,
  direction: null,
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
});

test('a selected frame names its own target, so an adopt never lands on the marked one', () => {
  assert.deepEqual(adoptTargetOf({ kind: 'component', targetId: 'karte' }, 'hero'), {
    section: 'karte',
    component: true,
  });
  assert.deepEqual(adoptTargetOf({ kind: 'section', targetId: 'hero' }, 'faq'), { section: 'hero' });
  assert.deepEqual(adoptTargetOf({ kind: null, targetId: null }, 'faq'), { section: 'faq' });
});

test('a selection whose frame left the canvas is not held', () => {
  const round = { kind: 'section', targetId: 'card', number: 1, options: [option('a'), option('b')] };
  const layout = roundsLayoutOf({ rounds: [round], current: null, expanded: new Set([1]) });
  const { selectId } = roundIdsOf(round, 'a');

  assert.equal(selectionHeldBy(layout, { selection: { id: selectId, label: 'a' } }), true);
  assert.equal(
    selectionHeldBy(roundsLayoutOf({ rounds: [], current: null, expanded: new Set() }), {
      selection: { id: selectId, label: 'a' },
    }),
    false,
  );
});

test('a pin sent after a component round was adopted is not answered by that settled round', () => {
  const state = { sectionRounds: [], settled: [{ kind: 'component', targetId: 'karte', number: 2 }] };
  const afterRound = newestRoundIn(state, 'startseite', { kind: 'component', id: 'karte' });
  const sent = { step: 'startseite', sentAt: 'x', afterRound, componentId: 'karte' };

  assert.equal(afterRound, 2);
  assert.deepEqual(openPinsOf([sent], { step: 'startseite', rounds: state.settled }), [sent]);
});

test('a pin without a target never matches a round frame of a section', () => {
  const page = { sections: [], replies: [] };
  const round = { kind: 'section', targetId: 'card', number: 1, options: [{ ...option('a'), page }] };
  const layout = pageLayoutOf({ option: { ...option('page'), page }, rounds: [round], expanded: new Set([1]) });
  const pin = { id: 'p', step: 'startseite', round: 1, option: 'a', x: 1, y: 1, text: 't', sentAt: null };

  assert.deepEqual(pinsOnCanvasOf(layout, { pins: [pin] }), []);
  assert.equal(pinsOnCanvasOf(layout, { pins: [{ ...pin, sectionId: 'card' }] }).length, 1);
});

test('frame ids of different targets and options never merge', () => {
  const one = roundIdsOf({ kind: 'section', targetId: 'hero', number: 1 }, 'a-r2-b');
  const two = roundIdsOf({ kind: 'section', targetId: 'hero-r1-a', number: 2 }, 'b');

  assert.notEqual(one.idBase, two.idBase);
  assert.notEqual(one.selectId, two.selectId);
});

test('usage counts one entry per part ref in the section html', () => {
  const page = (html) => freePageOf({ html: `<section data-section="n">${html}</section>` });
  const ref = (id) => `<studio-part ref="${id}">Abo</studio-part>`;

  assert.equal(usedByOf(page(ref('primary-button')), 'primary-button').length, 1);
  assert.equal(usedByOf(page(`${ref('primary-button')}${ref('primary-button')}`), 'primary-button').length, 2);
  assert.equal(usedByOf(page(`${ref('card')}<p>x</p>`), 'primary-button').length, 0);
  assert.equal(usedByOf(page('<p>Abo</p>'), 'primary-button').length, 0);
});

test('a section round and a component round with the same number and option never share an id', () => {
  const component = roundIdsOf({ kind: 'component', targetId: 'hero', number: 1 }, 'a');
  const section = roundIdsOf({ kind: 'section', targetId: 'hero', number: 1 }, 'a');

  assert.notEqual(component.idBase, section.idBase);
  assert.notEqual(component.selectId, section.selectId);
  assert.equal(roundIdsOf({ number: 2 }, 'c').idBase, 'r2:c');
});

test('a pin matches the frame of its own target, not a same-numbered round of another one', () => {
  const page = { sections: [{ id: 'hero' }, { id: 'faq' }], replies: [] };
  const roundOf = (targetId) => ({ kind: 'section', targetId, number: 1, options: [{ ...option('a'), page }] });
  const layout = pageLayoutOf({
    option: { ...option('page'), page },
    rounds: [roundOf('hero'), roundOf('faq')],
    expanded: new Set([1]),
  });
  const base = { id: 'p', step: 'startseite', round: 1, option: 'a', x: 10, y: 10, text: 't', sentAt: null };
  const frameOf = (id) => layout.frames.find((frame) => frame.id === `section:${id}:r1:a:desktop`);

  assert.notEqual(frameOf('hero').y, frameOf('faq').y);
  for (const id of ['hero', 'faq']) {
    const [pin] = pinsOnCanvasOf(layout, { pins: [{ ...base, sectionId: id }] });
    assert.equal(pin.y, frameOf(id).y + 10);
  }
});

test('a pin placed on a section round frame names that round section', () => {
  assert.deepEqual(
    pinPlaceOf({
      frame: { w: 1280, round: 1, kind: 'section', targetId: 'hero' },
      partId: 'primary-button',
      sectionId: 'hero',
    }),
    { sectionId: 'hero', width: 1280 },
  );
});

test('a sent pin retires only with a later round of its own target', () => {
  const sent = { step: 'startseite', sentAt: 'x', afterRound: 1, sectionId: 'hero' };
  const rounds = [
    { kind: 'component', targetId: 'hero', number: 2 },
    { kind: 'section', targetId: 'hero', number: 1 },
  ];

  assert.deepEqual(openPinsOf([sent], { step: 'startseite', rounds }), [sent]);
  assert.deepEqual(
    openPinsOf([sent], { step: 'startseite', rounds: [...rounds, { kind: 'section', targetId: 'hero', number: 2 }] }),
    [],
  );
});

test('a part is named from its record, else from its kind, never by its id', () => {
  assert.equal(partNameOf({ kind: 'button', name: 'Hauptbutton' }), 'Hauptbutton');
  assert.equal(partNameOf({ kind: 'button' }), 'Bauteil');
  assert.equal(partNameOf({ kind: 'card' }), 'Bauteil');
  assert.equal(partNameOf(undefined), 'Bauteil');
});
