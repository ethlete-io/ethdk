import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { emptyDirectionSource, mergeSketch, type SketchJson, sketchDirOf, writeFileMaking } from './sketch-actions.mts';

const product = 'tomflix';

const readySketch = (target: string, extra: Partial<SketchJson> = {}): SketchJson => ({
  target,
  status: 'ready',
  createdAt: '2026-12-10T10:00:00.000Z',
  rounds: [{ key: 'r1' }],
  variantInfo: { a: { round: 'r1' } },
  direction: { variant: 'a', decidedAt: '2026-12-10T11:00:00.000Z' },
  ...extra,
});

// B1487: a page checked against an open change of a part it imports merges only after that change.
test('a page that uses an open change of a merged part merges only after the change', (context) => {
  const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merge-order-')));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const write = (path: string, text: string) => writeFileMaking(join(designRoot, product, path), text);
  write('components/site-header/direction.component.ts', emptyDirectionSource('et-site-header'));
  write('merged.json', JSON.stringify({ 'components/site-header': { variant: 'a' } }));
  write(
    'sketches/components-site-header/sketch.json',
    JSON.stringify(readySketch('components/site-header', { change: { part: 'components/site-header', notes: [] } })),
  );
  write('sketches/components-site-header/a/direction.component.ts', emptyDirectionSource('et-site-header-edit'));
  write('sketches/pages-home/sketch.json', JSON.stringify(readySketch('pages/home', { blocks: [] })));
  write(
    'sketches/pages-home/a/direction.component.ts',
    "import SiteHeader from '@design/components/site-header';\n" + emptyDirectionSource('et-pages-home-a'),
  );
  const merge = (sketch: string) =>
    mergeSketch({ designRoot, product, sketch, isRed: () => false, write: writeFileMaking });

  assert.deepEqual(merge('pages-home'), {
    ok: false,
    reason:
      'Erst components-site-header mergen: diese Skizze ist gegen die offene Änderung von ' +
      'components/site-header geprüft.',
  });
  assert.equal(merge('components-site-header').ok, true);
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'components-site-header')), false);
  assert.equal(merge('pages-home').ok, true);
});
