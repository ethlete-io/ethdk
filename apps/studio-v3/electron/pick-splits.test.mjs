import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, PickRefusal } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { startStateOf } from './product-state.mjs';
import { writeNames } from './split-names-write.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const CASES = [
  { id: 'lagerleitstand', component: 'kennzahl', section: 'kennzahlen', others: ['Schichtplan', 'Störung'] },
  { id: 'tischlerei', component: 'frage', section: 'fragen', others: ['Holzart', 'Termin'] },
];
const ROUND = 'pages/start/layouts-round-';

const productOf = async (t, id) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-pick-splits-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await cp(join(PAGES, id), folder, { recursive: true });
  await cp(join(checkedInCase, '.ethlete/design/tomflix/start'), join(folder, 'start'), { recursive: true });
  await rm(join(folder, 'start/adopted.json'), { force: true });
  const ids = async (dir) => (await readdir(join(folder, dir)).catch(() => [])).sort();

  return {
    folder,
    read: (path) => readFile(join(folder, path), 'utf8').catch(() => null),
    write: (path, text) => writeFile(join(folder, path), text),
    ids: async () => ({ elements: await ids('elements'), components: await ids('components') }),
    pick: async (round) => (await adoptOption(folder, { step: 'startseite', round, id: 'seite' })).picked,
    tree: async () => {
      const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
      const paths = files.map((one) => join(one.parentPath, one.name)).sort();

      return Promise.all(paths.map(async (path) => [path, await readFile(path, 'base64')]));
    },
    errors: async () => (await startStateOf(folder, { pageId: 'start' })).errors,
  };
};

for (const { id, component, section, others } of CASES) {
  test(`${id}: the pick writes the page and its Bausteine at once`, async (t) => {
    const made = await productOf(t, id);
    const { split, round } = await made.pick(1);

    assert.deepEqual(JSON.parse(await made.read('pages/start/page.json')), { free: true, split: true });
    const { elements, components } = await made.ids();
    assert.ok(components.includes(component));
    const drawn = await made.read(`${ROUND}1/seite.html`);
    assert.deepEqual(elements, [...drawn.matchAll(/\sdata-section="([^"]+)"/gu)].map(([, name]) => name).sort());
    assert.equal(round, JSON.parse(await made.read('start/adopted.json')).startseite);
    const isSource = (path) => path.endsWith('.component.ts');
    const sources = Object.keys(split.files).filter(isSource);
    const sourcesNow = () => Promise.all(sources.map(made.read));
    for (const [path, text] of Object.entries(split.files))
      if (!isSource(path)) assert.equal(await made.read(path), text, path);
    const picked = await sourcesNow();
    assert.deepEqual(await made.errors(), []);
    assert.deepEqual(await sourcesNow(), picked, 'the pick already wrote the sources Studio generates');
  });

  test(`${id}: the names prompt of the picked page holds the names of all components of the product`, async (t) => {
    const made = await productOf(t, id);
    for (const [index, name] of [...others, 'Baustein 7'].entries()) {
      const own = `components/other-${index}`;
      await mkdir(join(made.folder, own), { recursive: true });
      await made.write(`${own}/other-${index}.json`, JSON.stringify({ name, tag: 'div', description: 'Lang erklärt' }));
      await made.write(`${own}/other-${index}.html`, `<i>${index}</i>`);
    }
    const { prompt } = (await made.pick(1)).split;

    const [, names] = /\n\nThese names stand already, use none of them: ([^\n]+)\.\n/u.exec(prompt) ?? [];
    assert.deepEqual(names?.split(', ').sort(), others);
    assert.doesNotMatch(prompt, /Lang erklärt/u);
    assert.ok(prompt.includes(`## components/${component}\n`));
  });

  test(`${id}: late names land whole after Studio opened the picked page`, async (t) => {
    const made = await productOf(t, id);
    const picked = await made.pick(1);
    assert.deepEqual(await made.errors(), []);
    const answer = { names: { [`components/${component}`]: 'Neuer Name', [`elements/${section}`]: 'Neuer Bereich' } };

    assert.equal((await writeNames(made.folder, { ...picked, answer })).state, 'named');
    const { elements, components } = await made.ids();
    assert.ok(components.includes('neuer-name') && elements.includes('neuer-bereich'));
    assert.deepEqual(await made.errors(), []);
    assert.match(await made.read('pages/start/page.component.ts'), /neuer-bereich/u);
  });

  test(`${id}: a new round picked over the split page has its Bausteine under the same ids`, async (t) => {
    const made = await productOf(t, id);
    await made.pick(1);
    assert.deepEqual(await made.errors(), []);
    const before = await made.ids();
    const path = `elements/${section}/${section}.html`;
    const edited = `${await made.read(path)}<p>Von Hand</p>`;
    await made.write(path, edited);
    await cp(join(made.folder, `${ROUND}1`), join(made.folder, `${ROUND}2`), { recursive: true });
    const { split } = await made.pick(2);

    assert.deepEqual(await made.ids(), before);
    assert.equal(await made.read(path), split.files[path]);
    assert.equal(await made.read(`pages/start/previous/${path}`), edited);
    assert.deepEqual(await made.errors(), []);
  });
}

const BROKEN = [
  ['the splitter throws on', '<main data-section="kopf" data-name="Kopf"><p>{ offen</p></main>\n', /EOF/u],
  [
    'whose only section cannot be cut out',
    '<main data-section="kopf" data-name="Kopf"><p>{{ fehlt }}</p></main>\n',
    /kopf/u,
  ],
  [
    'with one of two sections that cannot be cut out',
    '<main><section data-section="gut" data-name="Gut"><p>Ja</p></section><section data-section="lose" data-name="Lose"><p>{{ fehlt }}</p></section></main>\n',
    /lose/u,
  ],
];
for (const { id } of CASES)
  for (const [what, html, reason] of BROKEN)
    test(`${id}: the pick of a page ${what} changes nothing and can be made again`, async (t) => {
      const made = await productOf(t, id);
      const whole = await made.read(`${ROUND}1/seite.html`);
      await made.write(`${ROUND}1/seite.html`, html);
      await made.errors();
      const before = await made.tree();

      await assert.rejects(made.pick(1), (error) => error instanceof PickRefusal && reason.test(error.message));
      assert.deepEqual(await made.tree(), before);
      await made.write(`${ROUND}1/seite.html`, whole);
      assert.ok((await made.pick(1)).split.elements.length);
    });

test('a round with a page without a section is refused before the pick', async (t) => {
  const made = await productOf(t, 'tischlerei');
  await made.write(`${ROUND}1/seite.html`, '<main><p>Ohne Bereich</p></main>\n');

  assert.match((await made.errors()).join('\n'), /Kein Teil der Seite trägt data-section/u);
  await assert.rejects(made.pick(1), /nicht gefunden/u);
  assert.equal(await made.read('pages/start/page.json'), null);
});

for (const { id, section } of CASES) {
  test(`${id}: a split page or section Angular cannot parse names its error and the product still opens`, async (t) => {
    const made = await productOf(t, id);
    await made.pick(1);
    assert.deepEqual(await made.errors(), []);
    for (const path of ['pages/start/page.html', `elements/${section}/${section}.html`]) {
      const whole = await made.read(path);
      await made.write(path, `${whole}<p>{ offen</p>`);
      const state = await startStateOf(made.folder, { pageId: 'start' });
      assert.match(JSON.stringify([state.page.component, state.errors]), /Unexpected character/u, path);
      await made.write(path, whole);
      assert.deepEqual(await made.errors(), []);
    }
  });
}
