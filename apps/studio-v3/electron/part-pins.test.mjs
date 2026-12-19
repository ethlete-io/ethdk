import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { innermostPartOf, pinPlaceOf } from '../src/app/canvas-layout.ts';
import { addComment, targetOf } from './comments.mjs';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-part-pins-'));

after(() => rmSync(folder, { recursive: true, force: true }));

const card = { partId: 'card', rect: { left: 0, right: 400, top: 0, bottom: 300 } };
const button = { partId: 'primary-button', rect: { left: 100, right: 200, top: 200, bottom: 240 } };

test('the innermost part under a point wins, a button over its card', () => {
  assert.equal(innermostPartOf([card, button], { x: 150, y: 220 }), 'primary-button');
  assert.equal(innermostPartOf([button, card], { x: 150, y: 220 }), 'primary-button');
  assert.equal(innermostPartOf([card, button], { x: 20, y: 20 }), 'card');
  assert.equal(innermostPartOf([card, button], { x: 500, y: 20 }), null);
});

test('a pin names its part, section and frame width; unknown ones stay absent', () => {
  assert.deepEqual(pinPlaceOf({ frame: { w: 1280 }, partId: 'card', sectionId: 'products' }), {
    partId: 'card',
    sectionId: 'products',
    width: 1280,
  });
  assert.deepEqual(pinPlaceOf({ frame: { w: 390 }, partId: null, sectionId: null }), { width: 390 });
});

test('the pin fields are stored and a part pin targets its part', async () => {
  const comment = await addComment(folder, {
    step: 'startseite',
    round: null,
    option: 'page',
    optionName: 'Aktuell',
    section: 'Bühne',
    x: 1,
    y: 2,
    text: 'Knopf',
    ...pinPlaceOf({ frame: { w: 390 }, partId: 'primary-button', sectionId: 'hero' }),
  });

  assert.equal(comment.partId, 'primary-button');
  assert.equal(comment.sectionId, 'hero');
  assert.equal(comment.width, 390);
  assert.deepEqual(targetOf(comment), { kind: 'part', id: 'primary-button' });
});
