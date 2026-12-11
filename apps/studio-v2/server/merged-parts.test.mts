import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  childQueryOf,
  hostedChildExportOf,
  importedPieceOf,
  importLineOf,
  mergedNamesOf,
  mergedPartFileOf,
  mergedPartUsersOf,
  mergedPartsOf,
  partParentsOf,
  partsInPageOrderOf,
  sketchPartPathsOf,
  usedPieceOf,
  withSketchPartTags,
} from './merged-parts.mts';

test('resolves @design/<layer>/<part> to the merged part of the importing product', () => {
  const designRoot = '/project/.ethlete/design';

  assert.equal(
    mergedPartFileOf(
      designRoot,
      '@design/foundations/logo',
      `${designRoot}/tomflix/sketches/elements-header/a/direction.component.ts?t=1`,
    ),
    `${designRoot}/tomflix/foundations/logo/direction.component.ts`,
  );
  assert.equal(
    mergedPartFileOf(
      designRoot,
      '@design/foundations/logo',
      `${designRoot}/tomflix/elements/header/direction.component.ts`,
    ),
    `${designRoot}/tomflix/foundations/logo/direction.component.ts`,
  );
  assert.equal(mergedPartFileOf(designRoot, '@design/foundations/logo', '/project/src/main.ts'), null);
  assert.equal(mergedPartFileOf(designRoot, '@ethlete/core', `${designRoot}/tomflix/a.ts`), null);
});

test('resolves a host import to the sketch direction its child query names, else to the merged part', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-sketch-part-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const sketches = join(designRoot, 'tomflix', 'sketches');
  const capsule = (key: string) =>
    `@Component({ selector: 'et-variant-tomflix-elements-search-capsule-${key}', template: '' })\n` +
    'export default class DirectionComponent {}\n';
  const write = (path: string, text: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
  };
  write(join(sketches, 'components-catalog-bar', 'sketch.json'), JSON.stringify({ target: 'components/catalog-bar' }));
  write(
    join(sketches, 'elements-search-capsule', 'sketch.json'),
    JSON.stringify({ target: 'elements/search-capsule' }),
  );
  for (const key of ['a', 'b'])
    write(join(sketches, 'elements-search-capsule', key, 'direction.component.ts'), capsule(key));
  const host = join(sketches, 'components-catalog-bar', 'a', 'direction.component.ts');
  const childFile = (key: string) => join(sketches, 'elements-search-capsule', key, 'direction.component.ts');
  const merged = (part: string) => join(designRoot, 'tomflix', part, 'direction.component.ts');
  const hostOf = (key: string) => `${host}?t=1&${childQueryOf('elements-search-capsule', key)}`;

  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', hostOf('b')), childFile('b'));
  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', hostOf('a')), childFile('a'));
  assert.equal(mergedPartFileOf(designRoot, '@design/foundations/logo', hostOf('b')), merged('foundations/logo'));
  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', host), childFile('a'));
  assert.deepEqual(sketchPartPathsOf(join(designRoot, 'tomflix')), {
    '@design/elements/search-capsule': [childFile('a')],
  });

  const hostSource =
    "import SearchCapsule from '@design/elements/search-capsule';\n" +
    "@Component({ selector: 'et-variant-tomflix-catalog-bar-a', imports: [SearchCapsule], " +
    "template: '<header><et-variant-tomflix-elements-search-capsule-a /></header>' })\n" +
    'export default class DirectionComponent {}\n';
  assert.match(
    withSketchPartTags(designRoot, hostSource, hostOf('b')) ?? '',
    /<header><et-variant-tomflix-elements-search-capsule-b \/><\/header>/u,
  );
  assert.equal(withSketchPartTags(designRoot, hostSource, hostOf('a')), null);
  assert.equal(
    hostedChildExportOf(designRoot, hostSource, hostOf('b'))?.trim(),
    "export * as ɵhostedChild from '@design/elements/search-capsule';",
  );
  assert.equal(hostedChildExportOf(designRoot, hostSource, host), null);
  assert.equal(
    hostedChildExportOf(designRoot, hostSource, `${host}?part=elements%2Fsearch-capsule&lang.ts`)?.trim(),
    "export * as ɵhostedChild from '@design/elements/search-capsule';",
  );
  assert.equal(hostedChildExportOf(designRoot, hostSource, `${host}?part=elements%2Fsite-footer&lang.ts`), null);
  assert.equal(
    hostedChildExportOf(designRoot, hostSource, `${host}?${childQueryOf('components-catalog-bar', 'b')}`),
    null,
  );

  write(merged('elements/search-capsule'), capsule('a'));
  // B1487: another open sketch uses the open change of a merged part, so a page checks against the change unmerged.
  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', host), childFile('a'));
  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', hostOf('b')), childFile('b'));
  assert.deepEqual(sketchPartPathsOf(join(designRoot, 'tomflix')), {
    '@design/elements/search-capsule': [childFile('a')],
  });

  const mergedUser = join(designRoot, 'tomflix', 'components', 'catalog-bar', 'direction.component.ts');
  assert.equal(
    mergedPartFileOf(designRoot, '@design/elements/search-capsule', mergedUser),
    merged('elements/search-capsule'),
  );
  const ownDirection = join(sketches, 'elements-search-capsule', 'b', 'direction.component.ts');
  assert.equal(
    mergedPartFileOf(designRoot, '@design/elements/search-capsule', ownDirection),
    merged('elements/search-capsule'),
  );
});

test('lists the board and each named component of a merged part with its own import line', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-merged-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const logo = join(designRoot, 'tomflix', 'foundations', 'logo');
  mkdirSync(logo, { recursive: true });
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'foundations/logo': {} }));
  writeFileSync(
    join(logo, 'direction.component.ts'),
    [
      '@Component({ selector: \'et-logo-mark\', template: `<svg><path d="M0 0h46l18 18v6H44v76H20V24H0z" /></svg>` })',
      'export class LogoMark {}',
      'export class LogoSizes {}',
      "@Component({ selector: 'et-logo-d', imports: [LogoMark], template: `<et-logo-mark />` })",
      'export default class DirectionComponent {}',
    ].join('\n'),
  );

  const [part] = mergedPartsOf(designRoot, 'tomflix');

  assert.ok(part);
  assert.deepEqual(
    part.exports.map((partExport) => importLineOf(part, partExport)),
    [
      "import { LogoMark } from '@design/foundations/logo'; imports: [LogoMark]; <et-logo-mark />",
      "import FoundationsLogoPart from '@design/foundations/logo'; imports: [FoundationsLogoPart]; <et-logo-d />",
    ],
  );
  assert.deepEqual(part.exports[0]?.shapes, ['M0 0h46l18 18v6H44v76H20V24H0z']);
  assert.deepEqual(part.exports[1]?.shapes, []);
});

test('names a merged theme part as merged but keeps it out of the importable parts', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-merged-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const colors = join(designRoot, 'tomflix', 'foundations', 'colors');
  mkdirSync(colors, { recursive: true });
  cpSync(
    fileURLToPath(new URL('./__fixtures__/colors-typed-exports/direction.component.ts.txt', import.meta.url)),
    join(colors, 'direction.component.ts'),
  );
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'foundations/colors': {} }));

  assert.deepEqual(
    mergedNamesOf(designRoot, 'tomflix').map(({ part, isTheme }) => ({ part, isTheme })),
    [{ part: 'foundations/colors', isTheme: true }],
  );
  assert.deepEqual(mergedPartsOf(designRoot, 'tomflix'), []);
});

test('lists each merged part and the other merged parts that import it', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-merged-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const product = 'tomflix';
  const productRoot = join(designRoot, product);
  const entries = {
    'elements/rating-badge': "import RatingBadge from '@design/elements/rating-badge';",
    'elements/film-card': [
      "import RatingBadge from '@design/elements/rating-badge';",
      "import { RatingIcon } from '@design/elements/rating-badge';",
      "import Draft from '@design/elements/draft';",
    ].join('\n'),
    'views/film-detail': 'import { RatingIcon }\n  from "@design/elements/rating-badge";',
    'elements/logo': 'export default class Logo {}',
  };

  for (const [part, source] of Object.entries({
    ...entries,
    'elements/draft': "import RatingBadge from '@design/elements/rating-badge';",
  })) {
    const partRoot = join(productRoot, part);
    mkdirSync(partRoot, { recursive: true });
    writeFileSync(join(partRoot, 'direction.component.ts'), source);
  }

  writeFileSync(
    join(productRoot, 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(entries).map((part) => [part, {}]))),
  );

  assert.deepEqual(
    mergedPartUsersOf(designRoot, product),
    new Map([
      ['elements/rating-badge', ['elements/film-card', 'views/film-detail']],
      ['elements/film-card', []],
      ['views/film-detail', []],
      ['elements/logo', []],
    ]),
  );
});

test('lists only direct merged users with value imports in the same product', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-value-users-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const part = 'elements/badge';
  const importPath = `@design/${part}`;
  const writeProduct = (product: string, entries: Record<string, string>) => {
    const productRoot = join(designRoot, product);
    for (const [name, source] of Object.entries(entries)) {
      const partRoot = join(productRoot, name);
      mkdirSync(partRoot, { recursive: true });
      writeFileSync(join(partRoot, 'direction.component.ts'), source);
    }
    writeFileSync(
      join(productRoot, 'merged.json'),
      JSON.stringify(Object.fromEntries(Object.keys(entries).map((name) => [name, {}]))),
    );
  };

  writeProduct('cinema', {
    [part]: `import Badge from '${importPath}';`,
    'components/clause-type': `import type Badge from '${importPath}';`,
    'components/inline-types': `import { type Badge, type Score as Rating } from '${importPath}';`,
    'components/card': `import { type Score, Badge } from '${importPath}';\nimport OtherBadge from '${importPath}';`,
    'components/banner': `import Badge, { type Score } from '${importPath}';`,
    'components/rail': `import * as Badge from '${importPath}';`,
    'pages/detail': "import Card from '@design/components/card';",
  });
  writeProduct('other', { [part]: '', 'components/card': `import Badge from '${importPath}';` });

  assert.deepEqual(mergedPartUsersOf(designRoot, 'cinema').get(part), [
    'components/card',
    'components/banner',
    'components/rail',
  ]);
});

test('names the piece a user imports from a part, type-only and default imports left out', (context) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-v2-imported-piece-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const part = 'components/rating-badge';
  const pieceIn = (source: string) => {
    const file = join(dir, 'direction.component.ts');
    writeFileSync(file, source);
    return importedPieceOf(file, part);
  };

  assert.equal(pieceIn(`import { type Score, RatingBadge as Badge } from '@design/${part}';`), 'RatingBadge');
  assert.equal(pieceIn(`import Board, { RatingBadge } from '@design/${part}';`), 'RatingBadge');
  assert.equal(pieceIn(`import Board from '@design/${part}';`), null);
  assert.equal(pieceIn(`import type { RatingBadge } from '@design/${part}';`), null);
  assert.equal(pieceIn(`import { RatingBadge } from '@design/components/other';`), null);
});

test('resolves an unpicked sketch without a to its first drawn direction, at runtime and in typecheck', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-sketch-part-first-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const sketch = join(designRoot, 'tomflix', 'sketches', 'elements-search-capsule');
  const childFile = (key: string) => join(sketch, key, 'direction.component.ts');
  mkdirSync(join(designRoot, 'tomflix', 'sketches', 'components-catalog-bar', 'a'), { recursive: true });
  writeFileSync(join(sketch, '..', 'components-catalog-bar', 'sketch.json'), '{"target":"components/catalog-bar"}');
  for (const key of ['b', 'c']) {
    mkdirSync(join(sketch, key), { recursive: true });
    writeFileSync(childFile(key), 'export default class DirectionComponent {}\n');
  }
  writeFileSync(join(sketch, 'sketch.json'), JSON.stringify({ target: 'elements/search-capsule' }));
  const host = join(sketch, '..', 'components-catalog-bar', 'a', 'direction.component.ts');

  assert.equal(mergedPartFileOf(designRoot, '@design/elements/search-capsule', host), childFile('b'));
  assert.deepEqual(sketchPartPathsOf(join(designRoot, 'tomflix')), {
    '@design/elements/search-capsule': [childFile('b')],
  });
});

test('an old sub-part without a stored parent gets its one user as parent', () => {
  const parents = partParentsOf(
    new Map([
      ['pages/overview', null],
      ['elements/card', null],
      ['elements/button', null],
      ['elements/badge', 'elements/card'],
      ['elements/lonely', null],
    ]),
    new Map([
      ['pages/overview', []],
      ['elements/card', ['pages/overview']],
      ['elements/button', ['pages/overview', 'elements/card']],
      ['elements/badge', ['pages/overview']],
      ['elements/lonely', []],
    ]),
  );

  assert.deepEqual(Object.fromEntries(parents), {
    'pages/overview': null,
    'elements/card': 'pages/overview',
    'elements/button': null,
    'elements/badge': 'elements/card',
    'elements/lonely': null,
  });
});

test('a derived parent that leads back to the part is dropped', () => {
  const parents = partParentsOf(
    new Map([
      ['elements/a', null],
      ['elements/b', 'elements/a'],
    ]),
    new Map([
      ['elements/a', ['elements/b']],
      ['elements/b', ['elements/a']],
    ]),
  );

  assert.deepEqual(Object.fromEntries(parents), { 'elements/a': null, 'elements/b': 'elements/a' });
});

test('lists the parts a page imports in the order their tags first appear in it', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-page-order-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const files = {
    'components/rating-badge':
      "@Component({ selector: 'et-tomflix-rating-badge', template: '' })\nexport class RatingBadge {}\n" +
      "@Component({ selector: 'et-board', template: '' })\nexport default class Board {}",
    'components/genre-chip':
      "@Component({ selector: 'et-tomflix-genre-chip', template: '' })\nexport class GenreChip {}",
    'foundations/logo': "@Component({ selector: 'et-tomflix-logo', template: '' })\nexport class Logo {}",
    'pages/catalog': [
      "import { RatingBadge } from '@design/components/rating-badge';",
      "import { GenreChip } from '@design/components/genre-chip';",
      "import { Logo } from '@design/foundations/logo';",
      "import type { Score } from '@design/components/score';",
      "@Component({ selector: 'et-page', template: `<et-board-x /><et-tomflix-genre-chip /><et-tomflix-rating-badge />` })",
      'export class Page {}',
    ].join('\n'),
  };
  for (const [part, source] of Object.entries(files)) {
    mkdirSync(join(designRoot, 'tomflix', part), { recursive: true });
    writeFileSync(join(designRoot, 'tomflix', part, 'direction.component.ts'), source);
  }

  assert.deepEqual(partsInPageOrderOf(designRoot, 'tomflix', 'pages/catalog'), [
    'components/genre-chip',
    'components/rating-badge',
    'foundations/logo',
  ]);
});

test('a piece with a required input that the part board renders itself is not the standalone piece', (context) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-used-piece-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const part = 'components/offer-list';
  const board = (tag: string) =>
    [
      "@Component({ selector: 'et-offer-card', template: '' })",
      'export class OfferCard {',
      '  readonly offer = input.required<string>();',
      '}',
      "@Component({ selector: 'et-offer-list', template: '' })",
      'export class OfferList {}',
      `@Component({ selector: 'et-app-a-offer-list-board', template: \`${tag}<et-offer-list />\` })`,
      'export default class DirectionComponent {}',
    ].join('\n');
  const writeApp = (tag: string) => {
    const files: Record<string, string> = {
      [part]: board(tag),
      'pages/start': `import { OfferCard, OfferList } from '@design/${part}';`,
    };
    for (const [name, source] of Object.entries(files)) {
      mkdirSync(join(designRoot, 'app-a', name), { recursive: true });
      writeFileSync(join(designRoot, 'app-a', name, 'direction.component.ts'), source);
    }
    writeFileSync(join(designRoot, 'app-a', 'merged.json'), JSON.stringify({ [part]: {}, 'pages/start': {} }));
  };

  writeApp('<et-offer-card [offer]="offer" />');
  assert.equal(usedPieceOf(designRoot, 'app-a', part), 'OfferList');

  writeApp('');
  assert.equal(usedPieceOf(designRoot, 'app-a', part), 'OfferCard');

  writeApp('<et-offer-card />');
  assert.equal(usedPieceOf(designRoot, 'app-a', part), 'OfferCard');
});
