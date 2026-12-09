import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { layoutOf, recordLayout } from './sketch-clipped.mts';

const designRootOf = (context: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-clipped-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const direction = join(designRoot, 'blog', 'sketches', 'components-post-card', 'a');
  mkdirSync(direction, { recursive: true });
  writeFileSync(join(direction, 'direction.component.ts'), 'export default class {}');

  return designRoot;
};

const CUT = [{ kind: 'cut' as const, label: 'p "Ich bin Tom"' }];

test('a measured cell without findings replaces the report its squeezed predecessor left', (t) => {
  const designRoot = designRootOf(t);
  recordLayout(designRoot, 'blog', 'components-post-card', 'a', CUT);

  recordLayout(designRoot, 'blog', 'components-post-card', 'a@w390', []);

  assert.deepEqual(layoutOf(designRoot, 'blog', 'components-post-card', 'a'), []);
});

test('an empty report of the desktop cell keeps the cut the phone cell reported', (t) => {
  const designRoot = designRootOf(t);
  recordLayout(designRoot, 'blog', 'components-post-card', 'a@w390', CUT);

  recordLayout(designRoot, 'blog', 'components-post-card', 'a@w1440', []);

  assert.deepEqual(layoutOf(designRoot, 'blog', 'components-post-card', 'a'), CUT);
});

test('a report recorded before ready pictured the sketch does not count, so a cell that no longer renders is dropped', (t) => {
  const designRoot = designRootOf(t);
  recordLayout(designRoot, 'blog', 'components-post-card', 'a@w0', CUT);
  const picturedAt = Date.now() + 1;

  assert.deepEqual(layoutOf(designRoot, 'blog', 'components-post-card', 'a', picturedAt), []);
  assert.deepEqual(layoutOf(designRoot, 'blog', 'components-post-card', 'a'), CUT);
});
