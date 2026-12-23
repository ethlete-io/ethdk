import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partNameOf } from '../src/app/explorer-tree.ts';
import { innermostPartOf, pinPlaceOf, pinTargetOf } from '../src/app/canvas-layout.ts';

test('a part without a stored name is „Bauteil“, whatever its kind', () => {
  assert.equal(partNameOf({ kind: 'card', usedBy: [] }), 'Bauteil');
  assert.equal(partNameOf({ kind: 'card', name: 'Spielkarte', usedBy: [] }), 'Spielkarte');
});

test('a pin on a match card inside a competition card names the part, and both it and one beside it belong to the section', () => {
  const competition = { partId: 'card', rect: { left: 0, right: 600, top: 0, bottom: 400 } };
  const match = { partId: 'match-card', rect: { left: 20, right: 580, top: 120, bottom: 170 } };
  const inMatch = innermostPartOf([competition, match], { x: 300, y: 140 });
  const inSection = innermostPartOf([competition, match], { x: 300, y: 500 });

  assert.equal(inMatch, 'match-card');
  assert.equal(inSection, null);
  const onPart = pinPlaceOf({ frame: { w: 1280, round: null }, partId: inMatch, sectionId: 'pokale' });
  const onSection = pinPlaceOf({ frame: { w: 1280, round: null }, partId: inSection, sectionId: 'pokale' });
  assert.deepEqual(pinTargetOf(onPart), { kind: 'section', id: 'pokale' });
  assert.deepEqual(pinTargetOf(onSection), { kind: 'section', id: 'pokale' });
});
