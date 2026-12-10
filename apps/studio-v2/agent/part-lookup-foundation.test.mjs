import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';
import { lookupOutputOf, lookupPart } from './part-lookup.mjs';

const mergedPart = (t, part) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-part-lookup-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const product = 'saitenatelier';
  const productRoot = join(designRoot, product);
  const partRoot = join(productRoot, part);
  mkdirSync(partRoot, { recursive: true });
  writeFileSync(join(productRoot, 'merged.json'), JSON.stringify({ [part]: { variant: 'a', round: 'r1' } }));
  return {
    direction: join(partRoot, DIRECTION_ENTRY),
    lookup: () => lookupOutputOf([[part, lookupPart(designRoot, product, part)]], new Map()).join('\n'),
  };
};

test('lookup lists the exports of the merged saitenatelier icons foundation', (t) => {
  const { direction, lookup } = mergedPart(t, 'foundations/icons');
  copyFileSync(new URL('./fixtures/saitenatelier-icons.direction.component.ts.txt', import.meta.url), direction);

  const output = lookup();
  assert.ok(output.includes("import { provideSiteIcons, SITE_ICONS } from '@design/foundations/icons'"), output);
  assert.ok(
    output.includes(
      'import { PHONE_ICON, CHAT_ICON, MAIL_ICON, MENU_ICON, WRENCH_ICON, PACKAGE_ICON, SLIDERS_ICON, ' +
        "SINGLECOIL_ICON, HUMBUCKER_ICON } from '@design/foundations/icons'",
    ),
    output,
  );
  assert.doesNotMatch(output, /DirectionComponent|imports:|no piece to import|give it inputs|Next: edit/u);
});

test('lookup of a merged page without a piece gives no advice to create one', (t) => {
  const { direction, lookup } = mergedPart(t, 'pages/leistungen');
  writeFileSync(direction, 'export default class DirectionComponent {}');

  const output = lookup();
  assert.match(output, /^pages\/leistungen: merged pages\/leistungen \(from direction a, r1\)/u);
  assert.match(output, /^pages\/leistungen widths:/mu);
  assert.doesNotMatch(output, /no piece to import|give it inputs|Next: edit/u);
});
