import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designImportersOf } from '../design-importers.mts';
import { moduleUrlOf } from '../src/canvas/design-frame-urls.ts';

const DESIGN = '/p/.ethlete/design/';

test('a changed helper reaches every design source that imports it, directly or through another helper', () => {
  const helper = { file: `${DESIGN}a/shared.ts`, importers: new Set() };
  const mid = { file: `${DESIGN}a/mid.ts`, importers: new Set([helper]) };
  const frame = { file: `${DESIGN}a/v1/page.component.ts`, importers: new Set([mid]) };
  const other = { file: `${DESIGN}a/v2/page.component.ts`, importers: new Set() };
  helper.importers = new Set([mid, other]);
  mid.importers = new Set([frame]);
  const outside = { file: '/p/src/app.ts', importers: new Set([frame]) };
  frame.importers = new Set([outside]);

  const files = designImportersOf([helper], (file) => file.startsWith(DESIGN));

  assert.deepEqual(
    [...files].sort(),
    [`${DESIGN}a/mid.ts`, `${DESIGN}a/v1/page.component.ts`, `${DESIGN}a/v2/page.component.ts`].sort(),
  );
});

test('a project path with #, ? and % is encoded per segment, with the stamp as the query', () => {
  const url = moduleUrlOf('/tmp/Design #2/50% a?b/page.component.ts', 7);

  assert.equal(url, '/@fs/tmp/Design%20%232/50%25%20a%3Fb/page.component.ts?t=7');
  assert.equal(moduleUrlOf('C:/x/y.ts', 0), '/@fs/C:/x/y.ts');
});
