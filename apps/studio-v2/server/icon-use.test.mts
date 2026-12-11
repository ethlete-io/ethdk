import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shownIconsOf, type BoardIcon } from '../src/app/icon-board.mts';
import { iconsUsedIn, iconUseOf, sdkIconsOf } from './icon-use.mts';

const bundle = `
const CHECK_ICON = {
	name: "et-check",
	data: \`<svg/>\`
};
const CHEVRON_ICON = {
	name: "et-chevron",
	data: \`<svg/>\`
};
const STAR_ICON = {
	name: "et-star",
	data: \`<svg/>\`
};
class SelectComponent {
	static ɵcmp = i0.ɵɵngDeclareComponent({
		type: SelectComponent,
		providers: [provideIcons(CHEVRON_ICON, CHECK_ICON)],
	});
}
i0.ɵɵngDeclareClassMetadata({ type: SelectComponent });
`;

const icon = (name: string, own = false): BoardIcon => ({ name, svg: '', grid: 24, stroke: 2, own });

// Tom (11.12.): foundations/icons shows only the icons the product uses, like theme cells only for used themes.
test('the icon board lists only the icons a product part uses; a product without a use lists none', () => {
  const all = [icon('et-check'), icon('et-chevron'), icon('et-star')];

  assert.deepEqual(shownIconsOf(all, []).shown, []);
  assert.deepEqual(
    shownIconsOf(all, ['et-star']).shown.map(({ name }) => name),
    ['et-star'],
  );
});

test('only icons the product draws itself get construction and stroke details', () => {
  const all = [icon('et-check', true), icon('et-star')];
  const { shown, drawn } = shownIconsOf(all, ['et-star']);

  assert.deepEqual(
    shown.map(({ name }) => name),
    ['et-check', 'et-star'],
  );
  assert.deepEqual(
    drawn.map(({ name }) => name),
    ['et-check'],
  );
});

test('a part uses an icon by name, by constant, or through an SDK component it names', () => {
  const sdk = sdkIconsOf(bundle);

  assert.deepEqual([...sdk.byClass], [['SelectComponent', ['et-chevron', 'et-check']]]);
  assert.deepEqual([...iconsUsedIn('<span etIcon="et-star"></span>', sdk)], ['et-star']);
  assert.deepEqual([...iconsUsedIn("import { STAR_ICON } from '@ethlete/components';", sdk)], ['et-star']);
  assert.deepEqual([...iconsUsedIn('imports: [SelectComponent]', sdk)].sort(), ['et-check', 'et-chevron']);
  assert.deepEqual([...iconsUsedIn('<p>et-star in prose and a Select</p>', sdk)], []);
});

test('a product with no part and no SDK bundle uses no icon; a part with et-icon uses exactly that one', () => {
  const root = mkdtempSync(join(tmpdir(), 'icon-use-'));

  try {
    const designRoot = join(root, '.ethlete', 'design');
    const sdkDir = join(root, 'node_modules', '@ethlete', 'components', 'fesm2022');
    mkdirSync(sdkDir, { recursive: true });
    writeFileSync(join(sdkDir, 'ethlete-components.mjs'), bundle);
    mkdirSync(join(designRoot, 'shop', 'components', 'badge'), { recursive: true });

    assert.deepEqual(iconUseOf(designRoot, 'shop', 'foundations/icons'), []);

    writeFileSync(
      join(designRoot, 'shop', 'components', 'badge', 'direction.component.ts'),
      'export default class A { template = \'<span etIcon="et-star"></span>\'; }',
    );
    writeFileSync(
      join(designRoot, 'shop', 'merged.json'),
      JSON.stringify({ 'components/badge': { at: '2026-01-01' } }),
    );

    assert.deepEqual(iconUseOf(designRoot, 'shop', 'foundations/icons'), ['et-star']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
