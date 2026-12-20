import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fsPromises, { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { useTextWriter } from './atomic-write.mjs';
import { composedFilesOf, composedPageJsonOf, elementsOf, startPageFilesIn, usesOf } from './composed-page.mjs';
import { componentFindingsOf, extractElements, renderedLookOf, restoreUnfinishedSwap } from './extract.mjs';
import { pageFilesOf, pageOf } from './page.mjs';
import { repeatGroupsOf } from './repeats.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const files = pageFilesOf('start');
const same = async () => [
  { device: 'desktop', same: true },
  { device: 'phone', same: true },
];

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

test('a pending page reads as free and recovery takes back the parts the swap wrote', async (t) => {
  const dir = await freeProductOf(t);
  const free = await text(dir, files.html);
  await cp(join(dir, files.html), join(dir, files.dir, 'free.html'));
  await cp(join(dir, files.css), join(dir, files.dir, 'free.css'));
  await writeFile(join(dir, files.html), '<main></main>');
  const pending = composedPageJsonOf([], { pending: true, parts: { elements: ['kopf'], components: ['karte'] } });
  await writeFile(join(dir, files.page), pending);
  await mkdir(join(dir, 'components/karte'), { recursive: true });
  await writeFile(join(dir, 'components/karte/karte.html'), '<p>x</p>');
  await mkdir(join(dir, 'elements/kopf'), { recursive: true });
  await writeFile(join(dir, 'elements/kopf/kopf.html'), '<header data-section="kopf"></header>');

  const { html, css } = await startPageFilesIn(dir, files);
  assert.equal(pageOf(pending, { html, css }).composed, undefined);

  await restoreUnfinishedSwap(dir);

  assert.equal(await text(dir, files.html), free);
  assert.deepEqual(JSON.parse(await text(dir, files.page)), { free: true });
  assert.equal(existsSync(join(dir, 'components/karte')), false);
  assert.equal(existsSync(join(dir, 'elements/kopf')), false);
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

test('a split removes stale parts', async (t) => {
  const dir = await freeProductOf(t);
  await mkdir(join(dir, 'components/alt'), { recursive: true });
  await writeFile(join(dir, 'components/alt/alt.html'), '<p>alt</p>');

  const result = await extractElements(dir, { look: same });

  assert.equal(result.state, 'extracted');
  assert.equal(existsSync(join(dir, 'components/alt')), false);
});

test('a failed swap takes back the parts it wrote and keeps the components that were there', async (t) => {
  const dir = await freeProductOf(t);
  const free = await text(dir, files.html);
  await mkdir(join(dir, 'components/alt'), { recursive: true });
  await writeFile(join(dir, 'components/alt/alt.html'), '<p>alt</p>');
  await writeFile(join(dir, 'components/alt/alt.css'), 'p { color: red; }');
  const restore = useTextWriter(async (path, written) => {
    if (path.includes(`${files.page}.`) && written.includes('"composed"') && !written.includes('"pending"')) {
      throw new Error('disk full');
    }
    await writeFile(path, written);
  });
  t.after(restore);

  const result = await extractElements(dir, { look: same });

  assert.equal(result.state, 'refused');
  assert.equal(await text(dir, files.html), free);
  assert.deepEqual(JSON.parse(await text(dir, files.page)), { free: true });
  assert.equal(await text(dir, 'components/alt/alt.html'), '<p>alt</p>');
  assert.equal(await text(dir, 'components/alt/alt.css'), 'p { color: red; }');
  assert.equal(existsSync(join(dir, 'elements/titelbild')), false);
});

test('a missing phone frame does not pass the gate', async (t) => {
  const dir = await freeProductOf(t);

  const result = await extractElements(dir, { look: async () => [{ device: 'desktop', same: true }] });

  assert.equal(result.state, 'refused');
  assert.match(result.reason, /Mobil/u);
  assert.deepEqual(JSON.parse(await text(dir, files.page)), { free: true });

  const bitmap = { width: 1, height: 1, bitmap: Buffer.alloc(4) };
  const look = renderedLookOf({
    stateOf: async () => ({}),
    renderBitmaps: async () => ({ shots: [{ device: 'desktop', ...bitmap }] }),
  });
  assert.deepEqual(
    (
      await look(
        { html: '<main data-section="a"></main>', css: '' },
        { html: '<main data-section="a"></main>', css: '' },
      )
    ).map(({ device, same: matches }) => [device, matches]),
    [
      ['desktop', true],
      ['phone', false],
    ],
  );
});

test('a committed swap stays extracted when the staging folder cannot be removed', async (t) => {
  const dir = await freeProductOf(t);
  const locked = join(dir, files.dir, 'extract', 'elements');
  t.after(() => chmod(locked, 0o700).catch(() => undefined));
  const restore = useTextWriter(async (path, written) => {
    if (path.includes(`${files.page}.`) && written.includes('"composed"') && !written.includes('"pending"')) {
      await chmod(locked, 0o500);
    }
    await writeFile(path, written);
  });
  t.after(restore);

  const result = await extractElements(dir, { look: same });
  await chmod(locked, 0o700);

  assert.equal(result.state, 'extracted');
  assert.equal(JSON.parse(await text(dir, files.page)).composed, true);
});

test('coverage ignores a data-studio-use the agent wrote into the markup', () => {
  const card = (title) => `<div class="card"><h3>${title}</h3><p>Text</p></div>`;
  const html = `<main><section data-section="a">${card('A')}</section><section data-section="b">${card('B')}</section></main>`;
  const split = elementsOf({ html, css: '' });
  const forged = split.elements.map((element) => ({
    ...element,
    html: element.html.replace('<div class="card"', '<div class="card" data-studio-use="card"'),
  }));

  const lines = componentFindingsOf({
    groups: repeatGroupsOf(html),
    shell: split.shell,
    elements: forged,
    components: [],
  });

  assert.ok(lines.some((line) => line.includes('fehlt')));
});

test('the lift agent works in the staging folder and a write to the live page is undone and refused', async (t) => {
  const dir = await freeProductOf(t);
  const css = await text(dir, files.css);
  let cwd = null;
  const lift = (staging) => {
    cwd = staging;

    return {
      send: async () => writeFile(join(dir, files.css), `${css}\nbody { color: red; }\n`),
      stop: () => undefined,
    };
  };

  const result = await extractElements(dir, { look: same, lift });

  assert.equal(cwd, join(dir, files.dir, 'extract'));
  assert.equal(result.state, 'refused');
  assert.match(result.reason, /außerhalb/u);
  assert.equal(await text(dir, files.css), css);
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
