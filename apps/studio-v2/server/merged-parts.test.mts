import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importLineOf, mergedNamesOf, mergedPartFileOf, mergedPartUsersOf, mergedPartsOf } from './merged-parts.mts';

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
