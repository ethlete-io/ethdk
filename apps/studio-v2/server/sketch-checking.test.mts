import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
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
  assert.equal(JSON.parse(sketchJsonOf(designRoot, 'pages-watchlist')).checkingFor.part, 'components/genre-chip');
});

test('the merging direction of a sketch set to checking is kept as the before of its adaptation', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'pages-watchlist');
  const direction = readFileSync(join(sketchDir, 'b', 'direction.component.ts'), 'utf8');

  markUsersChecking(designRoot, 'tomflix', 'components/genre-chip');
  writeFileSync(join(sketchDir, 'b', 'direction.component.ts'), 'adapted');

  assert.equal(readFileSync(join(sketchDir, 'b.before', 'direction.component.ts'), 'utf8'), direction);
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
