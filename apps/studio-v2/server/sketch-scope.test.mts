import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from './sketch-actions.mts';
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
