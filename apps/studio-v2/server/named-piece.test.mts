import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lookupLinesOf, lookupNextLineOf, lookupPart } from '../agent/part-lookup.mjs';
import { mergedPartsOf } from './merged-parts.mts';
import { namedPieceSourceOf } from './named-piece.mts';

const FIXTURE = join(import.meta.dirname, '__fixtures__/rating-badge-static/direction.component.ts');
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

const projectWithSdkComponents = (
  context: import('node:test').TestContext,
  extraDeclarations = '',
  base: string | null = '@ethlete/components',
) => {
  const project = mkdtempSync(join(tmpdir(), 'named-piece-sdk-'));
  context.after(() => rmSync(project, { recursive: true, force: true }));

  const sdk = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'types'), { recursive: true });
  writeFileSync(join(sdk, 'package.json'), '{ "name": "@ethlete/components" }');
  writeFileSync(
    join(sdk, 'types', 'ethlete-components.d.ts'),
    `/** A small, non-interactive pill for a status word or a count. */
export declare class BadgeComponent {
  static ɵcmp: i0.ɵɵComponentDeclaration<BadgeComponent, "et-badge", never, {}, {}, never, never, true, never>;
}
/**
 * A static, dismissible page or
 * section message. Its actions are projected.
 * @example <et-banner />
 */
export declare class BannerComponent {
  static ɵcmp: i0.ɵɵComponentDeclaration<BannerComponent, "et-banner", never, {}, {}, never, never, true, never>;
}
export declare class DividerComponent {
  static ɵcmp: i0.ɵɵComponentDeclaration<DividerComponent, "et-divider", never, {}, {}, never, never, true, never>;
}
${extraDeclarations}`,
  );

  const designRoot = join(project, 'studio', 'design');
  if (base) {
    mkdirSync(designRoot, { recursive: true });
    writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { tomflix: { base } } }));
  }

  return (name: string) => {
    const found = lookupPart(designRoot, 'tomflix', name);
    return [...lookupLinesOf(found, name), lookupNextLineOf([[name, found]])].join('\n') + '\n';
  };
};

test('lookup banner includes the SDK purpose from the first sentence of its class JSDoc', (context) => {
  const lookup = projectWithSdkComponents(context);

  assert.equal(
    lookup('banner'),
    "banner: sdk, in @ethlete/components: import { BannerComponent } from '@ethlete/components'; selector et-banner; purpose: A static, dismissible page or section message. Fits? Use it; else sketch the product's own part\n" +
      'Next: import or use each of them; no sub-sketch needed.\n',
  );
});

test('lookup without the product base lists no SDK hit and no SDK catalog', (context) => {
  const lookup = projectWithSdkComponents(context, '', null);

  assert.equal(
    lookup('banner'),
    'banner: missing: create --parent a sub-sketch for it\nNext: create --parent a sub-sketch for banner' +
      ' and import its piece; never draw it inline in a part (a page draws it in place and names it in ready --blocks).\n',
  );
  assert.equal(
    lookup('tag'),
    'tag: missing: create --parent a sub-sketch for it\nNext: create --parent a sub-sketch for tag' +
      ' and import its piece; never draw it inline in a part (a page draws it in place and names it in ready --blocks).\n',
  );
});

test('lookup avatar keeps abbreviations inside the SDK purpose', (context) => {
  const lookup = projectWithSdkComponents(
    context,
    `/**
 * An image, falling back to projected content (e.g. an icon) when neither is set.
 * A failed image load falls back the same way.
 */
export declare class AvatarComponent {
  static ɵcmp: i0.ɵɵComponentDeclaration<AvatarComponent, "et-avatar", never, {}, {}, never, never, true, never>;
}
`,
  );

  assert.match(
    lookup('avatar'),
    /purpose: An image, falling back to projected content \(e\.g\. an icon\) when neither is set\. Fits\? Use it/u,
  );
});

test('lookup accordion renders inline JSDoc links in the SDK purpose', (context) => {
  const lookup = projectWithSdkComponents(
    context,
    `/**
 * A header driven by {@link AccordionDirective} with {@link AccordionGroupDirective group controls}
 * and {@linkcode AccordionContent}.
 */
export declare class AccordionComponent {
  static ɵcmp: i0.ɵɵComponentDeclaration<AccordionComponent, "et-accordion", never, {}, {}, never, never, true, never>;
}
`,
  );

  assert.match(
    lookup('accordion'),
    /purpose: A header driven by AccordionDirective with group controls and AccordionContent\. Fits\? Use it/u,
  );
});

test('lookup tag lists the full SDK catalog with the purposes available in the package', (context) => {
  const lookup = projectWithSdkComponents(context);

  assert.equal(
    lookup('tag'),
    'tag: missing: no SDK name match. Review @ethlete/components:\n' +
      "  et-badge: A small, non-interactive pill for a status word or a count.; import { BadgeComponent } from '@ethlete/components'\n" +
      "  et-banner: A static, dismissible page or section message.; import { BannerComponent } from '@ethlete/components'\n" +
      "  et-divider: import { DividerComponent } from '@ethlete/components'\n" +
      'Next: use an SDK component that fits, or create --parent a sub-sketch for tag' +
      ' and import its piece; never draw it inline in a part (a page draws it in place and names it in ready --blocks).\n',
  );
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

test('takes the first part element of the tomflix board when it sits in an @for over inline literals', () => {
  const tomflixBoard = readFileSync(
    join(import.meta.dirname, '__fixtures__/rating-badge-for-loop/direction.component.ts'),
    'utf8',
  );
  const source = namedPieceSourceOf(tomflixBoard, 'tomflix', 'components/rating-badge') ?? '';
  const piece = source.slice(0, source.indexOf('export class RatingBadge'));

  assert.match(source, /export class RatingBadge \{\n {2}readonly r = input<string>\('8,2'\);\n\}/u);
  assert.match(source, /import \{ Component, input \} from '@angular\/core';/u);
  assert.match(piece, /<span \[attr\.aria-label\]="'Bewertung ' \+ r\(\) \+ ' von 10'" class="badge">/u);
  assert.match(piece, /\{\{ ?r\(\) ?\}\}/u);
  assert.doesNotMatch(piece, /12\.480 Stimmen/u);
});

test('takes the lone wrapped element of the first section when no element has the part class', () => {
  const logoBoard = readFileSync(
    join(import.meta.dirname, '__fixtures__/tomflix-logo/direction.component.ts.txt'),
    'utf8',
  );
  const source = namedPieceSourceOf(logoBoard, 'tomflix', 'foundations/logo');

  assert.match(source ?? '', /selector: 'et-tomflix-logo',/u);
  assert.match(source ?? '', /export class Logo \{\}/u);
  const piece = (source ?? '').slice(0, (source ?? '').indexOf('export class Logo'));

  assert.match(piece, /<span class="lockup">/u);
  assert.doesNotMatch(piece, /class="board"|Kopfleiste/u);
});

test('takes no root element from a board whose template is not one element', () => {
  const cardBoard = `import { Component, input } from '@angular/core';

@Component({
  selector: 'et-tomflix-card-board',
  template: \`@if (loading()) {<p class="card-skeleton">lädt</p>} @else {<p class="card-title">Titel</p>}\`,
})
export default class CardBoard {
  readonly loading = input(false);
}
`;

  assert.equal(namedPieceSourceOf(cardBoard, 'tomflix', 'components/film-card'), null);
});

test('takes one chip of the merged tomflix genre-chip board, its loop item and state as inputs', () => {
  const genreChipBoard = readFileSync(
    join(import.meta.dirname, '__fixtures__/tomflix-genre-chip/direction.component.ts.txt'),
    'utf8',
  );
  const source = namedPieceSourceOf(genreChipBoard, 'tomflix', 'components/genre-chip') ?? '';
  const piece = source.slice(source.indexOf('@Component('), source.indexOf('export class GenreChip'));

  assert.match(source, /^import \{ Component, input, model, signal \} from '@angular\/core';/u);
  assert.match(piece, /selector: 'et-tomflix-genre-chip',/u);
  assert.match(piece, /template: `\n {4}<button\n {6}class="chip"/u);
  assert.match(piece, /\[attr\.aria-checked\]="genre\(\)\.name === selected\(\)"/u);
  assert.match(piece, /\(click\)="selected\.set\(genre\(\)\.name\)"/u);
  assert.match(piece, /<span class="label">\{\{ genre\(\)\.name \}\}<\/span>/u);
  assert.doesNotMatch(piece, /@for|class="row"|padding: 24px/u);
  assert.match(
    source,
    /export class GenreChip \{\n {2}readonly genre = input\.required<\{ name: string; count: number \}>\(\);\n {2}readonly selected = model\('Alle'\);\n\}\n\n@Component/u,
  );
  assert.ok(source.endsWith(genreChipBoard.slice(genreChipBoard.indexOf('@Component('))), 'the board stays unchanged');
  assert.equal(namedPieceSourceOf(source, 'tomflix', 'components/genre-chip'), null, 'a named piece exists');
});

test('lookup offers the genre chip piece with the bindings a loop on the user needs', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'named-piece-'));
  const partDir = join(designRoot, 'tomflix', 'components', 'genre-chip');
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  mkdirSync(partDir, { recursive: true });
  cpSync(
    join(import.meta.dirname, '__fixtures__/tomflix-genre-chip/direction.component.ts.txt'),
    join(partDir, 'direction.component.ts'),
  );
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'components/genre-chip': {} }));

  const found = lookupPart(designRoot, 'tomflix', 'genre-chip');

  assert.equal(found.kind, 'merged');
  assert.equal(
    found.kind === 'merged' && found.pieces[0],
    "import { GenreChip } from '@design/components/genre-chip'; imports: [GenreChip]; " +
      '<et-tomflix-genre-chip [genre]="..." [(selected)]="..." />; ' +
      'inputs genre: { name: string; count: number } (required), selected: string (two-way)',
  );
});
