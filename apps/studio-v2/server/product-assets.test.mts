import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { assetRequestOf } from './product-assets-route.mts';
import { assetTargetOf, productAssetsOf, unusedFontFamiliesOf } from './product-assets.mts';

const withDesignRoot = (run: (designRoot: string) => void) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'product-assets-'));

  try {
    run(designRoot);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
};

const write = (file: string, content: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

test('lists every asset, sub folders included, with the parts and directions that use it', () =>
  withDesignRoot((designRoot) => {
    const shop = join(designRoot, 'shop');
    write(join(shop, 'assets', 'logo.webp'), 'webp');
    write(join(shop, 'assets', 'unused.png'), 'png');
    write(join(shop, 'assets', 'mark.svg'), '<svg/>');
    write(join(shop, 'assets', 'icons', 'et-check.svg'), '<svg/>');
    write(join(shop, 'assets', 'fonts', 'fraunces-600-italic.woff2'), 'font');
    write(join(shop, 'assets', 'notes.txt'), 'text');
    write(join(shop, 'merged.json'), JSON.stringify({ 'components/hero': {}, 'foundations/typography': {} }));
    write(
      join(shop, 'components', 'hero', 'direction.component.ts'),
      "import logo from '@assets/logo.webp';\nimport mark from '@assets/mark.svg?raw';",
    );
    write(
      join(shop, 'foundations', 'typography', 'direction.component.ts'),
      "const styles = `--et-font-family-heading: 'Fraunces', serif;`;",
    );
    write(join(shop, 'sketches', 'components-card', 'sketch.json'), JSON.stringify({ target: 'components/card' }));
    write(
      join(shop, 'sketches', 'components-card', 'b', 'direction.component.ts'),
      'import logo from "@assets/logo.webp";',
    );
    write(join(shop, 'sketches', 'components-card', 'a', 'direction.component.ts'), 'export {};');

    const assets = productAssetsOf(designRoot, 'shop');

    assert.deepEqual(
      assets.map(({ path, kind, users }) => ({ path, kind, users })),
      [
        { path: 'fonts/fraunces-600-italic.woff2', kind: 'font', users: ['foundations/typography'] },
        { path: 'icons/et-check.svg', kind: 'svg', users: ['foundations/icons'] },
        { path: 'logo.webp', kind: 'image', users: ['components/hero', 'Skizze components/card, Richtung b'] },
        { path: 'mark.svg', kind: 'svg', users: ['components/hero'] },
        { path: 'notes.txt', kind: 'other', users: [] },
        { path: 'unused.png', kind: 'image', users: [] },
      ],
    );
    assert.deepEqual(assets[0]?.font, { family: 'Fraunces', weight: 600, style: 'italic' });
    assert.equal(assets[2]?.size, 4);
    assert.match(assets[2]?.url ?? '', /^\/@fs\/.+\/shop\/assets\/logo\.webp\?v=\d+$/u);
  }));

test('names the font families no part or direction uses', () =>
  withDesignRoot((designRoot) => {
    const shop = join(designRoot, 'shop');
    write(join(shop, 'assets', 'fonts', 'fraunces-600-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'manrope-400-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'manrope-700-normal.woff2'), 'font');
    write(join(shop, 'assets', 'fonts', 'instrument-sans-400-normal.woff2'), 'font');
    write(join(shop, 'merged.json'), JSON.stringify({ 'foundations/typography': {} }));
    write(
      join(shop, 'foundations', 'typography', 'direction.component.ts'),
      "const styles = `--et-font-family-heading: 'Fraunces', serif;`;",
    );

    assert.deepEqual(unusedFontFamiliesOf(designRoot, 'shop'), ['Instrument Sans', 'Manrope']);
    assert.deepEqual(unusedFontFamiliesOf(designRoot, 'none'), []);
  }));

test('a product without an assets folder has no assets', () =>
  withDesignRoot((designRoot) => assert.deepEqual(productAssetsOf(designRoot, 'shop'), [])));

test('an upload path stays inside the assets folder', () => {
  const assetsDir = '/design/shop/assets';

  assert.equal(assetTargetOf(assetsDir, 'logo.webp'), '/design/shop/assets/logo.webp');
  assert.equal(
    assetTargetOf(assetsDir, 'fonts/inter-400-normal.woff2'),
    '/design/shop/assets/fonts/inter-400-normal.woff2',
  );
  for (const path of ['', '..', '../merged.json', 'fonts/../../x', '/etc/passwd', 'a//b', './a', 'a\\..\\b', 'a/'])
    assert.equal(assetTargetOf(assetsDir, path), null, path);
});

test('a request names a valid product and, for an upload, a valid path', () => {
  const designRootFor = () => '/design';

  assert.deepEqual(assetRequestOf('/?product=shop', designRootFor), {
    product: 'shop',
    designRoot: '/design',
    target: null,
  });
  assert.equal(assetRequestOf('/?product=shop&path=a.png', designRootFor)?.target, '/design/shop/assets/a.png');
  assert.equal(assetRequestOf('/?product=..&path=a.png', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=..%2Fmerged.json', designRootFor), null);
  assert.equal(assetRequestOf('/?product=shop&path=', designRootFor), null);
});
