import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assetFileOf } from './project-assets.mts';
import { typeErrorsOf } from './sketch-typecheck.mts';

const productFixture = (context: import('node:test').TestContext, source: string) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-assets-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const product = join(root, '.ethlete', 'design', 'app');
  const direction = join(product, 'sketches', 'card', 'a', 'direction.component.ts');
  mkdirSync(join(product, 'assets'), { recursive: true });
  mkdirSync(join(product, 'sketches', 'card', 'a'), { recursive: true });
  writeFileSync(join(product, 'assets', 'poster.webp'), 'x');
  writeFileSync(direction, source);

  return { direction };
};

test('an @assets import of a file in the product assets folder type-checks', (context) => {
  const { direction } = productFixture(
    context,
    "import poster from '@assets/poster.webp';\nexport const url: string = poster;\n",
  );

  assert.deepEqual([...typeErrorsOf([direction])], []);
  assert.equal(assetFileOf('@assets/poster.webp?raw', direction)?.endsWith('assets/poster.webp'), true);
});

test('an @assets import of a missing file is refused', (context) => {
  const { direction } = productFixture(
    context,
    "import poster from '@assets/gone.webp';\nexport const url: string = poster;\n",
  );

  assert.match(typeErrorsOf([direction]).get(direction) ?? '', /@assets\/gone\.webp/u);
});

test('an @design-system import type-checks as Studio resolves it', (context) => {
  const { direction } = productFixture(
    context,
    "import { forceInteraction } from '@design-system';\nexport const force: unknown = forceInteraction;\n",
  );

  assert.deepEqual([...typeErrorsOf([direction])], []);
});
