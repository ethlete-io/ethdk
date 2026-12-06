import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { sketchFixtureCheckout } from './sketch-fixture.mjs';

const root = resolve(import.meta.dirname, '../../..');

// A lifted shared/ file whose outward import keeps the variant-folder depth fails to render as "Failed to load url".
test('every relative import of a fixture sketch with a shared folder resolves', () => {
  const checkout = sketchFixtureCheckout(root, 'sketch-fixture-spec-', 'pages/sketches');

  try {
    const sketch = join(checkout, '.ethlete/design/studio/sketches/pages-sketches');
    const broken = readdirSync(sketch, { recursive: true })
      .filter((path) => path.endsWith('.ts'))
      .flatMap((path) =>
        [...readFileSync(join(sketch, path), 'utf8').matchAll(/['"](\.{1,2}\/[^'"?]+)(?:\?[^'"]*)?['"]/gu)]
          .map(([, specifier]) => resolve(dirname(join(sketch, path)), specifier))
          .filter((target) => ![target, `${target}.ts`].some(existsSync))
          .map((target) => `${path} -> ${target}`),
      );

    assert.deepEqual(broken, []);
  } finally {
    rmSync(checkout, { recursive: true, force: true });
  }
});
