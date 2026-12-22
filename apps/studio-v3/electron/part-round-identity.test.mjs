import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  adoptTargetOf,
  openPinsOf,
  pageLayoutOf,
  pinsOnCanvasOf,
  roundIdsOf,
  roundsLayoutOf,
  selectionHeldBy,
} from '../src/app/canvas-layout.ts';
import { freePageOf } from './page.mjs';
import { partRoundNumberOf, usedByOf } from './parts.mjs';
import { newestRoundIn, startStateOf } from './product-state.mjs';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-identity-'));

after(() => rmSync(folder, { recursive: true, force: true }));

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
  assert.deepEqual(adoptTargetOf({ kind: 'part', targetId: 'card' }, { part: 'primary-button', section: 'hero' }), {
    part: 'card',
    section: null,
  });
  assert.deepEqual(adoptTargetOf({ kind: 'section', targetId: 'hero' }, { part: 'card', section: null }), {
    part: null,
    section: 'hero',
  });
  assert.deepEqual(adoptTargetOf({ kind: null, targetId: null }, { part: 'card', section: null }), {
    part: 'card',
    section: null,
  });
});

test('a selection whose frame left the canvas is not held', () => {
  const round = { kind: 'part', targetId: 'card', number: 1, options: [option('a'), option('b')] };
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

test('a pin sent after a part round was adopted is not answered by that settled round', () => {
  const state = {
    partRounds: [],
    sectionRounds: [],
    settled: [{ kind: 'part', targetId: 'card', number: 2 }],
  };
  const afterRound = newestRoundIn(state, 'startseite', { kind: 'part', id: 'card' });
  const sent = { step: 'startseite', sentAt: 'x', afterRound, partId: 'card' };

  assert.equal(afterRound, 2);
  assert.deepEqual(openPinsOf([sent], { step: 'startseite', rounds: state.settled }), [sent]);
});

test('a pin without a target never matches a round frame of a section or part', () => {
  const page = { sections: [], replies: [] };
  const round = { kind: 'part', targetId: 'card', number: 1, options: [{ ...option('a'), page }] };
  const layout = pageLayoutOf({ option: { ...option('page'), page }, rounds: [round], expanded: new Set([1]) });
  const pin = { id: 'p', step: 'startseite', round: 1, option: 'a', x: 1, y: 1, text: 't', sentAt: null };

  assert.deepEqual(pinsOnCanvasOf(layout, { pins: [pin] }), []);
  assert.equal(pinsOnCanvasOf(layout, { pins: [{ ...pin, partId: 'card' }] }).length, 1);
});

test('frame ids of different targets and options never merge', () => {
  const one = roundIdsOf({ kind: 'section', targetId: 'hero', number: 1 }, 'a-r2-b');
  const two = roundIdsOf({ kind: 'section', targetId: 'hero-r1-a', number: 2 }, 'b');

  assert.notEqual(one.idBase, two.idBase);
  assert.notEqual(one.selectId, two.selectId);
});

test('only canonical round numbers load as part rounds', async () => {
  assert.equal(partRoundNumberOf('round-1.json'), 1);
  assert.equal(partRoundNumberOf('round-01.json'), null);
  assert.equal(partRoundNumberOf('round-0.json'), null);
  assert.equal(partRoundNumberOf('round-99999999999999999999.json'), null);
  mkdirSync(join(folder, 'parts', 'card'), { recursive: true });
  const round = JSON.stringify({
    alternatives: [
      { id: 'a', name: 'A', why: 'w', recommended: true, appearance: { variant: 'filled' } },
      { id: 'b', name: 'B', why: 'w', appearance: { variant: 'outlined' } },
    ],
  });
  writeFileSync(join(folder, 'parts', 'card', 'round-01.json'), round);
  const state = await startStateOf(folder);

  assert.deepEqual(state.partRounds, []);
});

test('usage counts one entry per part ref in the section html', () => {
  const page = (html) => freePageOf({ html: `<section data-section="n">${html}</section>` });
  const ref = (id) => `<studio-part ref="${id}">Abo</studio-part>`;

  assert.equal(usedByOf(page(ref('primary-button')), 'primary-button').length, 1);
  assert.equal(usedByOf(page(`${ref('primary-button')}${ref('primary-button')}`), 'primary-button').length, 2);
  assert.equal(usedByOf(page(`${ref('card')}<p>x</p>`), 'primary-button').length, 0);
  assert.equal(usedByOf(page('<p>Abo</p>'), 'primary-button').length, 0);
});
