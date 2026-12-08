import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { mergedPartValueUsersOf } from './merged-part-users.mts';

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

  assert.deepEqual(mergedPartValueUsersOf(designRoot, 'cinema').get(part), [
    'components/card',
    'components/banner',
    'components/rail',
  ]);
});
