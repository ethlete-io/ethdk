import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { markUsersChecking } from './sketch-checking.mts';

const sketchJsonOf = (designRoot: string, sketch: string) =>
  readFileSync(join(designRoot, 'tomflix', 'sketches', sketch, 'sketch.json'), 'utf8');

test('merging genre-chip sets the ready sketch using it through film-card to checking', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  assert.deepEqual(markUsersChecking(designRoot, 'tomflix', 'components/genre-chip'), ['pages-watchlist']);
  assert.equal(JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist')).status, 'checking');
});

test('sketches that do not use the merged part or are not ready stay untouched', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const untouched = ['pages-start', 'components-genre-filter', 'components-genre-label'];
  const before = untouched.map((sketch) => sketchJsonOf(designRoot, sketch));

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');

  assert.deepEqual(
    untouched.map((sketch) => sketchJsonOf(designRoot, sketch)),
    before,
  );
});
