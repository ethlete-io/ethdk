import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { sketchUsersOf } from './sketch-users.mts';

test('open sketches use merged genre-chip through film-card or directly, never type-only', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  assert.deepEqual(sketchUsersOf(designRoot, 'tomflix', 'components/genre-chip'), [
    { sketch: 'components-genre-filter', uses: [{ direction: 'a', through: null }] },
    { sketch: 'pages-watchlist', uses: [{ direction: 'b', through: 'components/film-card' }] },
  ]);
});

test('a ready sketch importing only pages/catalog uses catalog, not genre-chip', (t) => {
  const designRoot = tomflixWithGenreChipUsers(t);

  assert.deepEqual(sketchUsersOf(designRoot, 'tomflix', 'pages/catalog'), [
    { sketch: 'pages-start', uses: [{ direction: 'b', through: null }] },
  ]);
  assert.deepEqual(sketchUsersOf(designRoot, 'tomflix', 'components/film-card'), [
    { sketch: 'pages-watchlist', uses: [{ direction: 'b', through: null }] },
  ]);
});
