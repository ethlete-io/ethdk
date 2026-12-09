import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from './sketch-actions.mts';
import { productThemeImportsOf } from './product-theme.mts';
import { readDesign } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';

test('the summary of a change sketch carries its scope, a sketch without one null', (context) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const scope = {
    note: 'N1',
    caseId: 'tonal-focus',
    theme: { surface: null, color: 'error' },
    forms: [{ inputs: { variant: 'tonal' }, caseId: 'tonal-focus', theme: { surface: null, color: 'error' } }],
    touches: ['interaction:focus-visible', 'color:error'],
  };
  const dir = sketchDirOf(designRootOf(project), product, 'components-film-card');
  writeFileMaking(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'components/film-card',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      mode: 'three-directions',
      change: { part: 'components/film-card', notes: ['N1'] },
      scope,
    }),
  );
  writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-scope-a'));
  const summaryOf = (sketch: string) =>
    readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);

  assert.deepEqual(summaryOf('components-film-card')?.scope, scope);
  assert.equal(summaryOf('elements-kopfleiste')?.scope, null);
});

test('an SDK rebuild round takes the theme parts of the consumer it was noted in', (context) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-')));
  const sdk = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-scope-sdk-')));
  context.after(() => [project, sdk].forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  cpSync(fixture, project, { recursive: true });
  const consumer = { project, product: 'praxis' };
  const dir = sketchDirOf(designRootOf(sdk), 'sdk', 'components-button');
  writeFileMaking(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'components/button',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      mode: 'three-directions',
      change: { part: 'components/button', notes: ['N1'] },
      scope: {
        note: 'N1',
        caseId: 'danger',
        theme: { surface: null, color: 'error' },
        forms: [{ inputs: { variant: 'filled' }, caseId: 'danger', theme: { surface: null, color: 'error' } }],
        touches: ['interaction:rest', 'color:error'],
        consumer,
      },
    }),
  );
  writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-sdk-components-button-a'));
  const themes = readDesign(project, undefined, sdk).sketches.find(
    (entry) => entry.product === 'sdk' && entry.id === 'components-button',
  )?.directions[0]?.themes;
  const expected = productThemeImportsOf(designRootOf(project), consumer.product);

  assert.ok(expected.length, 'the consumer has no theme parts');
  assert.deepEqual(themes, expected);
});
