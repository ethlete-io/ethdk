import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replaceSendOf, replacingKeptOf } from '../src/app/replace-flow.ts';

const start = { key: 'teetime', section: 'buehne' };
const walk = (steps) => steps.reduce((replacing, at) => replacingKeptOf(replacing, at), start);

test('switching product and coming back does not bring the replacing state back', () => {
  const result = walk([
    { key: 'frischling', step: 'startseite', section: 'buehne' },
    { key: 'teetime', step: 'startseite', section: 'buehne' },
  ]);

  assert.equal(result, null);
});

test('leaving Startseite and reselecting the section does not bring it back', () => {
  const result = walk([
    { key: 'teetime', step: 'farben', section: 'buehne' },
    { key: 'teetime', step: 'startseite', section: 'buehne' },
  ]);

  assert.equal(result, null);
});

test('picking another section ends it, staying on the section keeps it', () => {
  assert.equal(walk([{ key: 'teetime', step: 'startseite', section: 'kopf' }]), null);
  assert.deepEqual(walk([{ key: 'teetime', step: 'startseite', section: 'buehne' }]), start);
});

test('only typed input is the wish; a chip or a comment-only send is not', () => {
  assert.deepEqual(replaceSendOf({ replacing: true, text: 'Ein Video', typed: true }), {
    wish: 'Ein Video',
    keeps: false,
  });
  assert.deepEqual(replaceSendOf({ replacing: true, text: 'Mehr Teewissen', typed: false }), {
    wish: null,
    keeps: false,
  });
  assert.deepEqual(replaceSendOf({ replacing: true, text: '', typed: true }), { wish: null, keeps: true });
  assert.deepEqual(replaceSendOf({ replacing: false, text: 'Hallo', typed: true }), { wish: null, keeps: false });
});

test('a note chip answers the round like a reply chip: replacing ends, whatever the note says', () => {
  const note = { replacing: true, text: 'Nichts davon: Alles zu laut', typed: false };

  assert.deepEqual(replaceSendOf(note), { wish: null, keeps: false });
});
