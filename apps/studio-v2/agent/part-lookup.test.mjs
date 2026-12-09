import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mergedPartUsersOf } from '../server/merged-parts.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';
import { lookupOutputOf, lookupPart } from './part-lookup.mjs';

test('lookup lists the merged users immediately after each merged part', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const product = 'tomflix';
  const productRoot = join(designRoot, product);
  const entries = {
    'elements/rating': "@Component({ selector: 'rating-badge' })\nexport class Rating {}",
    'components/film-card': "import { Rating } from '@design/elements/rating';\nexport class FilmCard {}",
    'components/hero':
      "import { Rating } from '@design/elements/rating';\n@Component({ selector: 'film-hero' })\nexport class Hero {}",
  };
  for (const [part, source] of Object.entries(entries)) {
    const dir = join(productRoot, part);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, DIRECTION_ENTRY), source);
  }
  writeFileSync(
    join(productRoot, 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.keys(entries).map((part) => [part, { variant: 'a' }]))),
  );

  const looked = ['rating', 'hero'].map((name) => [name, lookupPart(designRoot, product, name)]);

  assert.deepEqual(lookupOutputOf(looked, mergedPartUsersOf(designRoot, product)), [
    "rating: merged elements/rating (from direction a): import { Rating } from '@design/elements/rating'; imports: [Rating]; <rating-badge />; do not sub-sketch it",
    'Used by: components/film-card, components/hero',
    "hero: merged components/hero (from direction a): import { Hero } from '@design/components/hero'; imports: [Hero]; <film-hero />; do not sub-sketch it",
    'Used by: none',
    'Next: import or use each of them; no sub-sketch needed.',
  ]);
});

test('lookup of a job word with no SDK name match says how the icon button takes its icon (f9live search)', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-part-lookup-icons-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  mkdirSync(designRoot, { recursive: true });
  writeFileSync(join(project, 'package.json'), '{ "name": "app" }');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { tomflix: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "1.0.0-next.79" }');
  copyFileSync(
    fileURLToPath(new URL('./fixtures/components-next-79-icon-button.d.ts.txt', import.meta.url)),
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
  );

  const output = lookupOutputOf([['search', lookupPart(designRoot, 'tomflix', 'search')]], new Map()).join('\n');

  assert.match(output, /\[et-icon-button\]: content: only \[etIcon\]; any other child is dropped/u);
  assert.match(output, /<i etIcon="et-align-center"><\/i> with provideIcons\(ALIGN_CENTER_ICON\)/u);
  assert.match(output, /et-align-center, .*et-upload/u);
  assert.match(
    output,
    /provideIcons\(\{ name: '<name>', data: '<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="100%" height="100%"/u,
  );
});
