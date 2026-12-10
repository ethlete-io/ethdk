import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking as write } from './sketch-actions.mts';
import { packageRebuildHostOf } from './sketch-host.mts';
import { readDesign, sketchStore } from './sketch-store.mts';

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

test('a child its open parent still draws inline is marked drawn inline until the parent imports it', () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-inline-')));
  const designRoot = designRootOf(project);
  const parent = sketchDirOf(designRoot, product, 'pages-kontakt');
  const child = sketchDirOf(designRoot, product, 'components-contact-channels');
  const channelsImport = "import { ContactChannels } from '@design/components/contact-channels';\n";
  const childOf = () => readDesign(project).sketches.find(({ id }) => id === 'components-contact-channels');

  write(
    join(parent, 'sketch.json'),
    JSON.stringify({ target: 'pages/kontakt', createdAt: '2026-12-10T13:30:00.000Z' }),
  );
  write(join(parent, 'c', 'direction.component.ts'), emptyDirectionSource('et-variant-tomflix-pages-kontakt-c'));
  write(
    join(child, 'sketch.json'),
    JSON.stringify({
      target: 'components/contact-channels',
      createdAt: '2026-12-10T13:37:34.000Z',
      parent: { sketch: 'pages-kontakt', direction: 'c' },
    }),
  );
  write(join(child, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-contact-channels-a'));

  const inline = childOf();
  write(
    join(parent, 'c', 'direction.component.ts'),
    channelsImport + emptyDirectionSource('et-variant-tomflix-pages-kontakt-c'),
  );
  const imported = childOf();
  rmSync(project, { recursive: true, force: true });

  assert.equal(inline?.parent?.drawnInline, true);
  assert.equal(inline?.directions[0]?.host, undefined);
  assert.equal(imported?.parent?.drawnInline, false);
  assert.ok(imported?.directions[0]?.host);
});

test('each direction of a change to a shared part names every merged user as its host', () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-users-')));
  const designRoot = designRootOf(project);
  const badgeImport = "import { Badge } from '@design/components/badge';\n";
  const sketch = sketchDirOf(designRoot, product, 'components-badge');

  write(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({
      'components/badge': { variant: 'a' },
      'components/card': { variant: 'a' },
      'components/hero': { variant: 'a' },
      'components/footer': { variant: 'a' },
    }),
  );
  write(join(designRoot, product, 'components', 'badge', 'direction.component.ts'), emptyDirectionSource('et-badge'));
  for (const user of ['card', 'hero'])
    write(
      join(designRoot, product, 'components', user, 'direction.component.ts'),
      badgeImport + emptyDirectionSource(`et-${user}`),
    );
  write(join(designRoot, product, 'components', 'footer', 'direction.component.ts'), emptyDirectionSource('et-footer'));
  write(
    join(sketch, 'sketch.json'),
    JSON.stringify({ target: 'components/badge', change: { part: 'components/badge', notes: [] } }),
  );
  for (const key of ['a', 'b']) write(join(sketch, key, 'direction.component.ts'), emptyDirectionSource('et-badge'));

  const directions = readDesign(project).sketches.find(({ id }) => id === 'components-badge')?.directions ?? [];
  const users = directions.map(({ key, users: hosts }) => [
    key,
    hosts?.map(({ part, host }) => [part, relative(project, host.entry), host.query]),
  ]);
  rmSync(project, { recursive: true, force: true });

  assert.deepEqual(
    users,
    ['a', 'b'].map((key) => [
      key,
      ['card', 'hero'].map((user) => [
        `components/${user}`,
        join('.ethlete', 'design', product, 'components', user, 'direction.component.ts'),
        `child=components-badge%3A${key}&lang.ts`,
      ]),
    ]),
  );
});

test("the dependency scan reads a parent's unmerged child as a plain file, without the cache query", () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-scan-')));
  const designRoot = designRootOf(project);
  const parent = sketchDirOf(designRoot, product, 'components-catalog-bar');
  const child = sketchDirOf(designRoot, product, 'components-search-capsule');
  const parentEntry = join(parent, 'a', 'direction.component.ts');
  const childEntry = join(child, 'a', 'direction.component.ts');

  write(join(parent, 'sketch.json'), JSON.stringify({ target: 'components/catalog-bar', direction: { variant: 'a' } }));
  write(
    parentEntry,
    "import { SearchCapsule } from '@design/components/search-capsule';\n" +
      emptyDirectionSource('et-variant-tomflix-components-catalog-bar-a'),
  );
  write(
    join(child, 'sketch.json'),
    JSON.stringify({
      target: 'components/search-capsule',
      parent: { sketch: 'components-catalog-bar', direction: 'a' },
    }),
  );
  write(childEntry, emptyDirectionSource('et-variant-tomflix-components-search-capsule-a'));

  const { handler: resolveId } = sketchStore(project).resolveId as {
    handler: (id: string, importer: string, options: { scan?: boolean }) => string | null;
  };
  const scanned = resolveId('@design/components/search-capsule', parentEntry, { scan: true });
  const served = resolveId('@design/components/search-capsule', parentEntry, {});
  rmSync(project, { recursive: true, force: true });

  assert.equal(scanned, childEntry);
  assert.match(served ?? '', /\?studio-v=\d+&lang\.ts$/u);
});

test('a package placement of the part renders the after board in place with its text as label', () => {
  const host = `import { Component } from '@angular/core';
import { ButtonComponent } from '@ethlete/components';
@Component({
  imports: [ButtonComponent],
  template: \`<p><button et-button type="button" variant="tonal" [size]="size" [class.wide]="wide">Film ansehen</button></p>\`,
})
export default class Host {}
`;
  const rebuild = {
    tag: 'et-button',
    selector: 'et-button-rebuild',
    inputs: ['variant', 'label'],
    imported: '@design-sdk/components/button',
  };
  const placed = packageRebuildHostOf(host, rebuild) ?? '';

  assert.match(placed, /^import ɵRebuiltPart from '@design-sdk\/components\/button';/u);
  assert.match(placed, /imports: \[ɵRebuiltPart, ButtonComponent\]/u);
  assert.ok(
    placed.includes(
      '<p><et-button-rebuild type="button" variant="tonal" [class.wide]="wide" label="Film ansehen"></et-button-rebuild></p>',
    ),
    placed,
  );
  assert.match(placed, /export \* as ɵhostedChild from '@design-sdk\/components\/button';\n$/u);
  assert.equal(packageRebuildHostOf(host.replace('et-button ', ''), rebuild), null);
});
