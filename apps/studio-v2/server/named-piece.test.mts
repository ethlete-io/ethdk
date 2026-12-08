import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookupLinesOf, lookupNextLineOf, lookupPart } from '../agent/part-lookup.mjs';
import { mergedPartsOf } from './merged-parts.mts';
import { namedPieceSourceOf } from './named-piece.mts';

const FIXTURE = join(import.meta.dirname, '__fixtures__/rating-badge-static/direction.component.ts');
const LOOP_ONLY_FIXTURE = join(import.meta.dirname, '__fixtures__/rating-badge/direction.component.ts');
const board = readFileSync(FIXTURE, 'utf8');

const designRootWithRatingBadge = (fixture = FIXTURE) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'named-piece-'));
  const partDir = join(designRoot, 'tomflix', 'components', 'rating-badge');

  mkdirSync(partDir, { recursive: true });
  cpSync(fixture, join(partDir, 'direction.component.ts'));
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'components/rating-badge': {} }));

  return { designRoot, file: join(partDir, 'direction.component.ts') };
};

test('adds the badge of the rating-badge board as its named piece and keeps the board as it is', () => {
  const source = namedPieceSourceOf(board, 'tomflix', 'components/rating-badge');

  assert.ok(source);
  assert.ok(source.includes(board.slice(board.indexOf('@Component('))), 'the board stays unchanged');
  assert.match(source, /selector: 'et-tomflix-rating-badge',/u);
  assert.match(source, /export class RatingBadge \{\}/u);
  assert.match(source, /<span class="badge" aria-label="Bewertung 8,2 von 10">/u);
  assert.match(source, /:host \{\n {6}display: contents;\n {6}color: var\(--et-surface-color-solid\);/u);
  assert.doesNotMatch(source.slice(0, source.indexOf('export class')), /Auf der Filmkarte|padding: 3\.2rem/u);
  assert.equal(namedPieceSourceOf(source, 'tomflix', 'components/rating-badge'), null, 'a named piece exists');
});

test('lookup writes the named piece of a merged board-only part once and offers it', (context) => {
  const { designRoot, file } = designRootWithRatingBadge();
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));

  const found = lookupPart(designRoot, 'tomflix', 'rating-badge');

  assert.equal(found.kind, 'merged');
  assert.deepEqual(found.kind === 'merged' && found.pieces, [
    "import { RatingBadge } from '@design/components/rating-badge'; imports: [RatingBadge]; <et-tomflix-rating-badge />",
  ]);
  assert.deepEqual(
    mergedPartsOf(designRoot, 'tomflix')[0]?.exports.map(({ name, isDefault }) => [name, isDefault]),
    [
      ['RatingBadge', false],
      ['ComponentsRatingBadgePart', true],
    ],
  );

  const written = readFileSync(file, 'utf8');
  lookupPart(designRoot, 'tomflix', 'rating-badge');
  assert.equal(readFileSync(file, 'utf8'), written);
});

test('writes no piece when the part element binds a member of the board', () => {
  const chips = `import { Component, signal } from '@angular/core';

@Component({
  selector: 'et-variant-tomflix-components-genre-chip-a',
  template: \`@for (genre of ['Drama']; track genre) {<button class="chip" (click)="selected.set(genre)">{{ genre }}</button>}\`,
})
export default class DirectionComponent {
  readonly selected = signal('');
}
`;

  assert.equal(namedPieceSourceOf(chips, 'tomflix', 'components/genre-chip'), null);
});

test('writes no piece from the tomflix-clean rating-badge board, whose only bound name is its own @for variable', (context) => {
  const loopOnly = readFileSync(LOOP_ONLY_FIXTURE, 'utf8');

  assert.equal(namedPieceSourceOf(loopOnly, 'tomflix', 'components/rating-badge'), null);

  const { designRoot, file } = designRootWithRatingBadge(LOOP_ONLY_FIXTURE);
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));

  const found = lookupPart(designRoot, 'tomflix', 'rating-badge');

  assert.deepEqual(found, { kind: 'board', part: 'components/rating-badge', source: '' });
  assert.match(lookupLinesOf(found, 'rating-badge')[0] ?? '', /as a board only, no piece to import: create --parent/u);
  assert.equal(lookupNextLineOf([['rating-badge', found]]), 'Next: create --parent a sub-sketch for rating-badge.');
  assert.equal(readFileSync(file, 'utf8'), loopOnly);
});
