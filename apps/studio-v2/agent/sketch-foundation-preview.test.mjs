import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readDesign } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-b1552-config-'));
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../libs/studio/src/lib/design/__fixtures__/b1543-saitenatelier/.ethlete/design', import.meta.url),
);

const spacingPart = (value) => `import { Component } from '@angular/core';

@Component({ selector: 'et-saitenatelier-spacing', template: '', styles: \`:host { --et-spacing: ${value}; }\` })
export default class DirectionComponent {}
`;

test('a foundation change sketch draws its users with the spacing of its direction, not the merged one', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1552-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  cpSync(fixture, designRoot, { recursive: true });
  const product = join(designRoot, 'saitenatelier');
  const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'));
  mkdirSync(join(product, 'foundations', 'spacing'), { recursive: true });
  writeFileSync(join(product, 'foundations', 'spacing', 'direction.component.ts'), spacingPart('0.4rem'));
  merged['foundations/spacing'] = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-10T14:00:00.000Z' };
  writeFileSync(join(product, 'merged.json'), JSON.stringify(merged));

  const created = spawnSync(process.execPath, [script, 'surface-names', '--product', 'saitenatelier'], {
    cwd: project,
    encoding: 'utf8',
  });
  assert.equal(created.status, 0, created.stderr);
  const sketchRoot = join(product, 'sketches', 'surface-names');
  const json = JSON.parse(readFileSync(join(sketchRoot, 'sketch.json'), 'utf8'));
  writeFileSync(
    join(sketchRoot, 'sketch.json'),
    JSON.stringify({ ...json, change: { ...json.change, parts: [{ part: 'foundations/spacing', direction: 'a' }] } }),
  );
  writeFileSync(join(sketchRoot, 'a', 'direction.component.ts'), spacingPart('0.6rem'));

  const sketch = readDesign(project).sketches.find(({ id }) => id === 'surface-names');
  assert.ok(sketch?.directions.length);
  for (const direction of sketch.directions) assert.equal(direction.scale['--et-spacing'], '0.6rem');
});
