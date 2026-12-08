import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking as write } from './sketch-actions.mts';
import { readDesign } from './sketch-store.mts';

const product = 'tomflix';
const capsuleImport = "import SearchCapsule from '@design/elements/search-capsule';\n";

const hostOfChild = (editImportsChild: boolean) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-host-')));
  const designRoot = designRootOf(project);
  const merged = join(designRoot, product, 'elements', 'header', 'direction.component.ts');
  const child = sketchDirOf(designRoot, product, 'elements-search-capsule');
  const edit = sketchDirOf(designRoot, product, 'elements-header');

  write(join(designRoot, product, 'merged.json'), JSON.stringify({ 'elements/header': { variant: 'a' } }));
  write(merged, capsuleImport + emptyDirectionSource('et-variant-tomflix-elements-header-a'));
  write(
    join(child, 'sketch.json'),
    JSON.stringify({
      target: 'elements/search-capsule',
      createdAt: '2026-12-08T10:00:00.000Z',
      parent: { sketch: 'elements-header', direction: 'a' },
    }),
  );
  write(join(child, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-capsule-a'));
  write(
    join(edit, 'sketch.json'),
    JSON.stringify({ target: 'elements/header', createdAt: '2026-12-08T11:00:00.000Z' }),
  );
  write(
    join(edit, 'a', 'direction.component.ts'),
    (editImportsChild ? capsuleImport : '') + emptyDirectionSource('et-variant-tomflix-elements-header-a'),
  );

  const host = readDesign(project).sketches.find(({ id }) => id === 'elements-search-capsule')?.directions[0]?.host;
  rmSync(project, { recursive: true, force: true });

  return { host: host && relative(project, host.entry), merged: relative(project, merged) };
};

test('a child of a merged parent keeps the merged part as host when an edit sketch opens under the same id', () => {
  for (const editImportsChild of [true, false]) {
    const { host, merged } = hostOfChild(editImportsChild);

    assert.equal(host, merged, `edit imports the child: ${editImportsChild}`);
  }
});
