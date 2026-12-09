import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tomflixWithGenreChipUsers } from './__fixtures__/tomflix-genre-chip-users.mts';
import { designRootOf } from './sketch-actions.mts';
import { rebuildUsersOf, sketchUsersOf } from './sketch-users.mts';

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

test('scoped rebuild sketch lists users with before/after of the rebuild', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-rebuild-users-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file: string, value: unknown) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const project = join(root, 'consumer');
  const sdkDesign = designRootOf(join(root, 'sdk'));
  const consumerDesign = designRootOf(project);
  const rebuilds = join(sdkDesign, 'sdk', 'rebuilds', 'n-1');
  const consumer = { project, product: 'example' };
  const part = 'components/button';

  write(join(sdkDesign, 'sdk', 'sketches', 'components-button', 'sketch.json'), {
    target: part,
    status: 'in progress',
    scope: { note: 'n-1', caseId: 'c', theme: { surface: null, color: null }, forms: [], touches: [], consumer },
  });
  write(join(rebuilds, 'rebuild.json'), {
    owner: 'sdk',
    part,
    note: 'n-1',
    consumer,
    revision: 2,
    publishedAt: '2026-12-09T10:00:00.000Z',
    after: 'revisions/2/after/direction.component.ts',
    cases: [
      {
        id: 'c',
        before: { inputs: {}, interaction: 'rest', theme: {} },
        after: { inputs: {}, interaction: 'rest', theme: {} },
      },
    ],
  });
  write(join(rebuilds, 'revisions', '2', 'after', 'direction.component.ts'), 'export default class After {}\n');
  write(join(consumerDesign, 'example', 'merged.json'), { 'components/card': {}, 'components/tag': {} });
  write(join(consumerDesign, 'example', 'components', 'card', 'direction.component.ts'), '<et-button>Ja</et-button>');
  write(join(consumerDesign, 'example', 'components', 'tag', 'direction.component.ts'), '<span></span>');

  assert.deepEqual(rebuildUsersOf(sdkDesign, 'sdk', 'components-button'), [
    {
      part: 'components/card',
      entry: join(consumerDesign, 'example', 'components', 'card', 'direction.component.ts'),
      afterEntry: join(rebuilds, 'revisions', '2', 'after', 'direction.component.ts'),
      revision: 2,
    },
  ]);

  write(join(rebuilds, 'revisions', '2', 'verdicts.json'), {
    revision: 2,
    verdicts: { c: { verdict: 'unchanged', reason: null } },
  });

  assert.deepEqual(rebuildUsersOf(sdkDesign, 'sdk', 'components-button'), []);
});
