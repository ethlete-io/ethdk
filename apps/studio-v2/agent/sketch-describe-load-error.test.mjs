import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sketchDirOf } from '../server/sketch-actions.mts';
import { describeDirection } from './commands/ready.mjs';

test('describe names the missing module of a direction that does not load', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'describe-load-'));
  const designRoot = join(root, '.ethlete', 'design');
  const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-kopfleiste');
  mkdirSync(join(sketchDir, 'a'), { recursive: true });
  writeFileSync(
    join(sketchDir, 'a', 'direction.component.ts'),
    `import { SearchCapsule } from '@design/elements/search-capsule';\nexport default class DirectionComponent { capsule = SearchCapsule; }\n`,
  );
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({ target: 'elements/kopfleiste', status: 'in progress', variantInfo: { a: { round: 'r1' } } }),
  );
  const printed = t.mock.method(console, 'log', () => undefined);
  t.after(() => rmSync(root, { recursive: true, force: true }));

  await describeDirection({
    designRoot,
    product: 'tomflix',
    sketch: 'elements-kopfleiste',
    direction: 'a',
    description: 'Kapsel.',
    cost: 'Ein Baustein.',
  });

  const output = printed.mock.calls.map(({ arguments: [line] }) => String(line)).join('\n');
  assert.match(output, /Richtung a: Typfehler .*Cannot find module '@design\/elements\/search-capsule'/u);
});
