import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bausteinFileOf, bausteinFolderOf, designRefOf, fsUrlOf } from '../src/canvas/design-frame-urls.ts';

test('a rewritten design asset URL maps back to the product-relative path the design source wrote', () => {
  const product = '/tmp/run x/project/.ethlete/design/kino/';

  assert.equal(designRefOf(fsUrlOf(`${product}assets/images/fehlt.png`)), 'assets/images/fehlt.png');
  assert.equal(designRefOf(`${fsUrlOf(`${product}assets/bild ä.svg`)}#icon`), 'assets/bild ä.svg#icon');
  assert.equal(
    designRefOf(`http://127.0.0.1:4321${fsUrlOf(`${product}assets/images/hero.jpg`)}?t=12`),
    'assets/images/hero.jpg',
  );
  assert.equal(designRefOf('assets/images/fehlt.png'), 'assets/images/fehlt.png');
  assert.equal(designRefOf('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(designRefOf('/@fs/home/a/node_modules/x/a.png'), '/@fs/home/a/node_modules/x/a.png');
});

test('a stack names the Baustein whose code is nearest to the throw, and none when the page threw', () => {
  const product = '/p/.ethlete/design/kino/';
  const page = `${product}pages/start/`;
  const folder = bausteinFolderOf(`${page}page.component.ts`, 'studio-component-karte');
  const folders = { page, bausteine: [folder] };
  const inPage = `at Seite.klick (http://127.0.0.1:1/@fs${page}page.component.ts?t=1:3:4)`;
  const inBaustein = `at Karte.zeile (http://127.0.0.1:1/@fs${folder}karte.component.ts?t=1:3:4)`;

  assert.equal(folder, `${product}components/karte/`);
  assert.equal(bausteinFolderOf(`${page}page.component.ts`, 'et-button'), null);
  assert.equal(
    bausteinFolderOf(`${product}components/karte/drawings/karte/karte.component.ts`, 'studio-karte-level-1'),
    `${product}components/karte/drawings/karte-level-1/`,
  );
  assert.equal(bausteinFileOf(`${inBaustein}\n${inPage}`, folders), 'components/karte/karte.component.ts');
  assert.equal(bausteinFileOf(`${inPage}\n${inBaustein}`, folders), null);
  assert.equal(bausteinFileOf('Error: x', folders), null);
});
