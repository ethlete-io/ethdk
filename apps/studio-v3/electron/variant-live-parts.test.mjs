import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { replaceFiles } from './start-page-replace.mjs';
import { changeTo, enterState, historyOf, keepState } from './states.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const ROUND = 'pages/start/layouts-round-2';
const CSS = '.eigen { color: red; }';
const SOURCE = 'export class Eigen {\n  eigen = signal(1);\n}\n';

const metaOf = (name, more = {}) => JSON.stringify({ name, why: 'Weil.', recommended: name === 'a', ...more });
const placedIn = (html) => [...new Set([...html.matchAll(/\sstudio-element-([\w-]+)/gu)].map(([, id]) => id))].sort();
const importedIn = (source) =>
  [...source.matchAll(/from '\.\.\/\.\.\/\.\.\/elements\/([\w-]+)\//gu)].map(([, id]) => id).sort();
const changedIn = (now, then) =>
  [...new Set([...now.keys(), ...then.keys()])].filter((path) => now.get(path) !== then.get(path));
/** Studio may write the head of these two anew; `keepState` compares the rest. */
const HEAD_ONLY = new Set([`${ROUND}/a.component.ts`, `${ROUND}/b.component.ts`]);
const READING = '<p>{{ stand() }}</p>';
const withMember = (source) => source.replace(/(export class \w+ \{)/u, "$1\n  stand = signal('offen');\n");

const cutProduct = async (t, name) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-live-parts-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'produkt');
  await cp(join(FIXTURES, name), folder, { recursive: true });
  const read = (path) => readFile(join(folder, path), 'utf8');
  await startStateOf(folder);
  const first = await read('pages/start/layouts-round-1/seite.component.ts');
  await adoptOption(folder, { step: 'startseite', round: 1, id: 'seite' });
  const variantsOf = async (pageId, number) =>
    Object.fromEntries(
      (await startStateOf(folder, { pageId })).layoutRounds
        .find((round) => round.number === number)
        .variants.map((variant) => [variant.id, variant.page]),
    );

  await writeFile(
    join(folder, 'pages/start/page.component.ts'),
    withMember(await read('pages/start/page.component.ts')),
  );

  return { dir, folder, read, first, variantsOf, html: await read('pages/start/page.html') };
};

for (const name of ['tischlerei', 'lagerleitstand']) {
  test(`${name}: a variant of the cut start page draws every part it places, with the page's css and class`, async (t) => {
    const { folder, read, first, variantsOf, html } = await cutProduct(t, name);
    await writeFiles(folder, {
      [`${ROUND}/a.json`]: metaOf('a'),
      [`${ROUND}/a.html`]: html,
      [`${ROUND}/b.json`]: metaOf('b'),
      [`${ROUND}/b.html`]: `${html}\n<section data-section="weg" data-name="Weg" studio-element-weg></section>`,
      [`${ROUND}/b.css`]: CSS,
      [`${ROUND}/b.component.ts`]: SOURCE,
      [`${ROUND}/c.json`]: metaOf('c'),
      [`${ROUND}/c.html`]: `${html}\n${READING}`,
      [`${ROUND}/d.json`]: metaOf('d'),
      [`${ROUND}/d.html`]: '<section data-section="neu" data-name="Neu"><h1>Neu</h1></section>',
    });
    const { a, b, c, d } = await variantsOf('start', 2);
    const source = await readFile(a.component.file, 'utf8');
    assert.ok(placedIn(html).length > 2);
    assert.deepEqual(importedIn(source), placedIn(html));
    assert.equal(a.component.error, undefined);
    assert.equal(a.free.css, await read('pages/start/page.css'));
    assert.match(source, /styleUrl: '\.\/a\.page\.css'/u);
    assert.equal(await read(`${ROUND}/a.page.css`), a.free.css);
    assert.match(d.component.file, /\/d\.component\.ts$/u);
    assert.doesNotMatch(await read(`${ROUND}/d.component.ts`), /stand = signal/u);
    assert.equal(c.component.error, undefined);
    assert.match(c.component.file, /c\.page\.component\.ts$/u);
    const reading = await read(`${ROUND}/c.page.component.ts`);
    assert.match(reading, /stand = signal\('offen'\)/u);
    assert.deepEqual(importedIn(reading), placedIn(html));
    const written = await readdir(join(folder, ROUND));
    for (const own of ['a.css', 'c.css', 'c.component.ts']) assert.ok(!written.includes(own), own);
    assert.ok(
      b.component.refusals.some((line) => line.includes('studio-element-weg')),
      JSON.stringify(b.component.refusals),
    );
    assert.equal(b.free.css, CSS);
    assert.match(await read(`${ROUND}/b.component.ts`), /eigen = signal\(1\)/u);
    assert.equal(await read('pages/start/layouts-round-1/seite.component.ts'), first);
    const css = await read('pages/start/page.css');
    assert.ok(css.trim());
    await adoptOption(folder, { step: 'startseite', round: 2, id: 'c' });
    assert.equal(await read('pages/start/page.css'), css);
    assert.match(await read('pages/start/page.component.ts'), /stand = signal\('offen'\)/u);
  });

  test(`${name}: drawing a variant with the page's css and class is no step of its own, undo and redo lead to the same files`, async (t) => {
    const { dir, folder, read, html } = await cutProduct(t, name);
    const states = join(dir, 'states');
    await startStateOf(folder);
    await writeFiles(folder, {
      [`${ROUND}/a.json`]: metaOf('a'),
      [`${ROUND}/a.html`]: html,
      [`${ROUND}/b.json`]: metaOf('b'),
      [`${ROUND}/b.html`]: `${html}\n${READING}`,
      // The class an older Studio wrote for a variant without one.
      [`${ROUND}/a.component.ts`]: 'export class A {}\n',
      [`${ROUND}/b.component.ts`]: 'export class B {}\n',
    });
    const treeOf = async () =>
      new Map(
        await Promise.all(
          (await readdir(folder, { recursive: true, withFileTypes: true }))
            .filter((entry) => entry.isFile())
            .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
            .filter((path) => !path.startsWith('start/undo') && !HEAD_ONLY.has(path))
            .sort()
            .map(async (path) => [path, await read(path)]),
        ),
      );
    const keep = () => keepState(states, folder, { isOutside: true });
    const goTo = async (id) => {
      const { next, remove } = await changeTo(states, folder, id);
      await replaceFiles(folder, { next, remove });
      await enterState(states, id);
      await startStateOf(folder);
      assert.deepEqual(await keep(), { id, isNew: false });
    };
    const drawn = await keep();
    await startStateOf(folder);
    assert.deepEqual(await keep(), { id: drawn.id, isNew: false }, 'the first read of a remembered state');
    const before = await treeOf();
    await adoptOption(folder, { step: 'startseite', round: 2, id: 'b' });
    await startStateOf(folder);
    const picked = await keep();
    assert.equal(picked.isNew, true);
    const after = await treeOf();
    await goTo(drawn.id);
    assert.deepEqual(changedIn(await treeOf(), before), []);
    await goTo(picked.id);
    assert.deepEqual(changedIn(await treeOf(), after), []);
    assert.equal((await historyOf(states)).states.length, 2);
  });

  test(`${name}: a variant of a cut further page takes the css and class of its content`, async (t) => {
    const { folder, read, variantsOf } = await cutProduct(t, name);
    const dir = 'pages/team/layouts-round';
    const page = { page: { name: 'Team' } };
    await writeFiles(folder, {
      [`${dir}-1/a.json`]: metaOf('a', page),
      [`${dir}-1/a.html`]:
        '<main class="team"><p>{{ stand() }}</p><section data-section="leute" data-name="Leute"><h1>Team</h1></section></main>',
      [`${dir}-1/a.css`]: '.team { animation: auf 1s; }\n@keyframes auf { from { opacity: 0; } }',
      [`${dir}-1/a.component.ts`]: `export class Team {\n  stand = signal('offen');\n}\n`,
      [`${dir}-1/b.json`]: metaOf('b', page),
      [`${dir}-1/b.html`]: '<section data-section="ueber" data-name="Über"><h1>Über</h1></section>',
    });
    await adoptOption(folder, { step: 'startseite', round: 1, id: 'a', pageId: 'team' });
    const content = await read('pages/team/content.html');
    await writeFiles(folder, {
      [`${dir}-2/a.json`]: metaOf('a', page),
      [`${dir}-2/a.html`]: content,
      [`${dir}-2/b.json`]: metaOf('b', page),
      [`${dir}-2/b.html`]: '<section data-section="neu" data-name="Neu"><h1>Neu</h1></section>',
    });
    const { a, b } = await variantsOf('team', 2);
    assert.equal(a.component.error, undefined);
    const css = await read('pages/team/content.css');
    assert.match(css, /@keyframes/u);
    assert.deepEqual(
      (await readdir(join(folder, `${dir}-2`))).filter((file) => !file.includes('.page.')),
      ['a.html', 'a.json', 'b.html', 'b.json'],
    );
    assert.equal(b.component.error, undefined);
    assert.doesNotMatch(await read(`${dir}-2/b.page.component.ts`), /stand = signal/u);
    const drawn = await read(`${dir}-2/a.page.component.ts`);
    assert.match(drawn, /stand = signal\('offen'\)/u);
    assert.ok(importedIn(drawn).includes('leute'));
    await adoptOption(folder, { step: 'startseite', round: 2, id: 'a', pageId: 'team' });
    assert.equal(await read('pages/team/content.html'), content);
    assert.equal(await read('pages/team/content.css'), css);
    assert.match(await read('pages/team/content.component.ts'), /stand = signal\('offen'\)/u);
    assert.ok(!(await readdir(join(folder, `${dir}-1`))).includes('b.css'));
  });
}
