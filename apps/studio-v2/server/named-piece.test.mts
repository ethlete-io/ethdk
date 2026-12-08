import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookupPart } from '../agent/part-lookup.mjs';
import { mergedPartsOf } from './merged-parts.mts';
import { namedPieceSourceOf } from './named-piece.mts';

const FIXTURE = join(import.meta.dirname, '__fixtures__/rating-badge/direction.component.ts');
const board = readFileSync(FIXTURE, 'utf8');

const designRootWithRatingBadge = () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'named-piece-'));
  const partDir = join(designRoot, 'tomflix', 'components', 'rating-badge');

  mkdirSync(partDir, { recursive: true });
  cpSync(FIXTURE, join(partDir, 'direction.component.ts'));
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'components/rating-badge': {} }));

  return { designRoot, file: join(partDir, 'direction.component.ts') };
};

test('adds the badge of the rating-badge board as its named piece and keeps the board as it is', () => {
  const source = namedPieceSourceOf(board, 'tomflix', 'components/rating-badge');

  assert.ok(source);
  assert.ok(source.includes(board.slice(board.indexOf('@Component('))), 'the board stays unchanged');
  assert.match(source, /^import \{ Component, input \} from '@angular\/core';/u);
  assert.match(source, /selector: 'et-tomflix-rating-badge',/u);
  assert.match(source, /export class RatingBadge \{\n {2}readonly r = input\('8,2'\);\n\}/u);
  assert.match(source, /<span \[attr\.aria-label\]="'Bewertung ' \+ r\(\) \+ ' von 10'" class="badge">/u);
  assert.match(source, /\{\{ r\(\) \}\}/u);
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
