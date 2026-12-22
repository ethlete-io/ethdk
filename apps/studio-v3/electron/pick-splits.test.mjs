import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { startStateOf } from './product-state.mjs';
import { writeNames } from './split-names-write.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const CASES = [
  { id: 'lagerleitstand', component: 'kennzahl', section: 'kennzahlen' },
  { id: 'tischlerei', component: 'frage', section: 'fragen' },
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
    errors: async () => (await startStateOf(folder, { pageId: 'start' })).errors,
  };
};

for (const { id, component, section } of CASES) {
  test(`${id}: the pick writes the page and its Bausteine at once`, async (t) => {
    const made = await productOf(t, id);
    const { split, round } = await made.pick(1);

    assert.deepEqual(JSON.parse(await made.read('pages/start/page.json')), { free: true, split: true });
    const { elements, components } = await made.ids();
    assert.ok(components.includes(component));
    const drawn = await made.read(`${ROUND}1/seite.html`);
    assert.deepEqual(elements, [...drawn.matchAll(/\sdata-section="([^"]+)"/gu)].map(([, name]) => name).sort());
    assert.equal(round, JSON.parse(await made.read('start/adopted.json')).startseite);
    for (const [path, text] of Object.entries(split.files)) assert.equal(await made.read(path), text, path);
    assert.deepEqual(await made.errors(), []);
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

test('a page the splitter throws on is picked as one free page, with the reason in the log', async (t) => {
  const made = await productOf(t, 'tischlerei');
  const html = '<main data-section="kopf" data-name="Kopf"><p>{ offen</p></main>\n';
  await made.write(`${ROUND}1/seite.html`, html);
  const log = t.mock.method(console, 'error', () => undefined);

  assert.equal(await made.pick(1), undefined);
  assert.equal(await made.read('pages/start/page.html'), html);
  assert.deepEqual(JSON.parse(await made.read('pages/start/page.json')), { free: true });
  assert.deepEqual(await made.ids(), { elements: [], components: [] });
  assert.match(log.mock.calls[0].arguments[0], /is not split: Unexpected character "EOF"/u);
});

test('a page whose only section cannot be cut out is picked as one free page, with the reason in the log', async (t) => {
  const made = await productOf(t, 'lagerleitstand');
  const html = '<main data-section="kopf" data-name="Kopf"><p>{{ fehlt }}</p></main>\n';
  await made.write(`${ROUND}1/seite.html`, html);
  const log = t.mock.method(console, 'error', () => undefined);

  assert.equal(await made.pick(1), undefined);
  assert.equal(await made.read('pages/start/page.html'), html);
  assert.deepEqual(await made.ids(), { elements: [], components: [] });
  assert.match(log.mock.calls[0].arguments[0], /is not split: no section to split/u);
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
