import assert from 'node:assert/strict';
import fsPromises, { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { composedFilesOf, composedPageJsonOf, usesOf } from './composed-page.mjs';
import { startPageFilesIn } from './page-files.mjs';
import { pageFilesOf } from './page.mjs';
import { repeatGroupsOf } from './repeats.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const files = pageFilesOf('start');

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-b1979-codex-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  const round = join(dir, 'pages/start/layouts-round-2');
  await cp(join(round, 'stoebern.html'), join(dir, files.html));
  await cp(join(round, 'stoebern.css'), join(dir, files.css));
  await writeFile(join(dir, files.page), '{\n  "free": true\n}\n');

  return dir;
};

const text = (dir, path) => readFile(join(dir, path), 'utf8');

test('a read racing the swap never pairs the free page.json with the shell', async (t) => {
  const dir = await freeProductOf(t);
  const free = await text(dir, files.html);
  const original = fsPromises.readFile;
  let swapped = false;
  fsPromises.readFile = async (path, ...rest) => {
    if (!swapped && String(path).endsWith(files.html)) {
      swapped = true;
      await original(join(dir, files.css), 'utf8').then((css) => writeFile(join(dir, files.dir, 'free.css'), css));
      await writeFile(join(dir, files.dir, 'free.html'), free);
      await writeFile(join(dir, files.page), composedPageJsonOf([], { pending: true, parts: {} }));
      await writeFile(join(dir, files.html), '<main><studio-use part="kopf"></studio-use></main>');
    }

    return original(path, ...rest);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fsPromises.readFile = original;
    syncBuiltinESMExports();
  });

  const read = await startPageFilesIn(dir, files);

  assert.equal(read.html, free);
  assert.match(read.pageText, /"pending"/u);
});

test('composing ignores the css of parts the page does not place', () => {
  const composed = composedFilesOf({
    shell: '<main><studio-use part="a"></studio-use></main>',
    css: '',
    order: [],
    elements: [
      { id: 'a', html: '<section data-section="a"><p>a</p></section>', css: '.a { color: red; }' },
      { id: 'alt', html: '<section data-section="alt"></section>', css: 'p { color: blue; }' },
    ],
    components: [{ id: 'weg', props: {}, html: '<p></p>', css: 'p { color: green; }' }],
  });

  assert.equal(composed.css, '.a { color: red; }');
});

test('a use keeps a quoted > and decodes every named entity', () => {
  const html = '<studio-use part="karte" title="A > B" lang="Fran&ccedil;ais" aktiv></studio-use>';

  assert.deepEqual(usesOf(html), [{ part: 'karte', props: { title: 'A > B', lang: 'Français', aktiv: true } }]);
  const composed = composedFilesOf({
    shell: '<main><studio-use part="s"></studio-use></main>',
    css: '',
    order: [],
    elements: [{ id: 's', html: `<section data-section="s">${html}</section>`, css: '' }],
    components: [
      {
        id: 'karte',
        props: { title: 'text', lang: 'text', aktiv: 'flag' },
        html: '<p><studio-prop name="title"></studio-prop> <studio-prop name="lang"></studio-prop></p>',
        css: '',
      },
    ],
  });
  assert.equal(composed.html, '<main><section data-section="s"><p>A &gt; B Français</p></section></main>');
});

test('a hidden flag inside a hidden flag removes both and keeps the following sibling', () => {
  const composed = composedFilesOf({
    shell: '<main><studio-use part="s"></studio-use></main>',
    css: '',
    order: [],
    elements: [{ id: 's', html: '<section data-section="s"><studio-use part="k"></studio-use></section>', css: '' }],
    components: [
      {
        id: 'k',
        props: { a: 'flag', b: 'flag' },
        html: '<div><p studio-if="a">x<span studio-if="b">y</span></p><em>keep</em></div>',
        css: '',
      },
    ],
  });

  assert.equal(composed.html, '<main><section data-section="s"><div><em>keep</em></div></section></main>');
});

test('tables with implicit bodies do not break repeat detection', () => {
  const table = (name) =>
    `<table class="${name}"><tr><td>Eins</td><td>Zwei</td></tr><tr><td>Drei</td><td>Vier</td></tr></table>`;
  const html = `<main><section data-section="a">${table('x')}</section><section data-section="b">${table('y')}</section></main>`;

  assert.doesNotThrow(() => repeatGroupsOf(html));
});
