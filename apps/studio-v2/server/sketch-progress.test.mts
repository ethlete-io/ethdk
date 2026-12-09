import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sketchProgress } from './sketch-progress.mts';

test('after "Erst 3 Richtungen" a sub-sketch names only the new directions as drawn, not the kept a', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'blog', 'sketches', 'elements-portrait');
  const sketchFile = join(sketchDir, 'sketch.json');
  const sketchOf = (keys: string[], mode?: string) =>
    JSON.stringify({
      status: 'in progress',
      parent: 'pages-home',
      mode,
      variantInfo: Object.fromEntries(keys.map((key) => [key, {}])),
    });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(sketchFile, sketchOf(['a']));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('blog', 'elements-portrait', sketchFile);

    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    await progress.changed(join(sketchDir, 'a', 'direction.component.ts'));

    const chosen = sketchOf(['a', 'b', 'c', 'd'], 'three-directions');
    progress.own(sketchFile, chosen);
    writeFileSync(sketchFile, chosen);
    await progress.changed(sketchFile);

    assert.deepEqual(progress.stateOf('blog', 'elements-portrait').steps, ['zeichnet b', 'zeichnet c', 'zeichnet d']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
