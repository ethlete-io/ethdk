import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption, isPlaceRewritten, PickRefusal } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { startStateOf } from './product-state.mjs';
import { writeNames } from './split-names-write.mjs';
import { variantFilesOf } from './variant-page-files.mjs';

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
    pick: async (round, inWork = []) =>
      (await adoptOption(folder, { step: 'startseite', round, id: 'seite', inWork })).picked,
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
  await assert.rejects(made.pick(1), /gibt es nicht mehr/u);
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

for (const { id } of CASES)
  test(`${id}: the older round is picked while a newer one is written, which stays open and can be picked after it`, async (t) => {
    const made = await productOf(t, id);
    const copy = `${made.folder}-shown`;
    t.after(() => rm(copy, { recursive: true, force: true }));
    await cp(made.folder, copy, { recursive: true });
    await cp(join(made.folder, `${ROUND}1`), join(made.folder, `${ROUND}2`), { recursive: true });
    const isRewritten = () =>
      isPlaceRewritten(made.folder, copy, { round: 1, id: 'seite', section: null, pageId: 'start' });
    assert.equal(await isRewritten(), false);

    await cp(join(made.folder, `${ROUND}2`), join(copy, `${ROUND}2`), { recursive: true });
    const { newest } = await made.pick(1, [2]);
    assert.equal(newest, 2);
    assert.equal(JSON.parse(await made.read('start/adopted.json')).startseite, 1);
    await made.pick(2);
    assert.equal(JSON.parse(await made.read('start/adopted.json')).startseite, 2);

    await made.write(`${ROUND}1/seite.html`, '<section data-section="neu">Neu</section>');
    assert.equal(await isRewritten(), true);
  });

for (const { id } of CASES) {
  test(`${id}: a finished newer round closes with a pick of an older one, one in work stays open`, async (t) => {
    const made = await productOf(t, id);
    for (const number of [2, 3])
      await cp(join(made.folder, `${ROUND}1`), join(made.folder, `${ROUND}${number}`), { recursive: true });
    await made.pick(1, [3]);

    assert.equal((await startStateOf(made.folder)).adoptedUpTo.startseite, 2);
  });

  test(`${id}: a round in work keeps the look of the page it was drawn on, whatever is picked meanwhile`, async (t) => {
    const made = await productOf(t, id);
    const cssOf = async (round) =>
      (await variantFilesOf(made.folder, { pageId: 'start', round, id: 'seite', html: '<main></main>' })).css;
    const draw = async (round, css) => {
      await cp(join(made.folder, `${ROUND}1`), join(made.folder, `${ROUND}${round}`), { recursive: true });
      await (css ? made.write(`${ROUND}${round}/seite.css`, css) : rm(join(made.folder, `${ROUND}${round}/seite.css`)));
    };
    await draw(2, null);
    await made.pick(1, [2]);
    assert.equal(await cssOf(2), '', 'no page stood yet');

    await made.pick(2);
    await made.write('pages/start/page.css', '.alt { color: red; }');
    await draw(3, 'body { color: blue; }');
    await draw(4, null);
    assert.equal(await cssOf(4), '.alt { color: red; }');
    await made.pick(3, [4]);
    assert.equal(await cssOf(4), '.alt { color: red; }', 'the page before the pick');
    await draw(5, null);
    assert.match(await cssOf(5), /color: blue/u);
  });
}

for (const { id, section } of CASES)
  test(`${id}: the older round of a section is picked while a newer one is written, which stays open`, async (t) => {
    const made = await productOf(t, id);
    await made.pick(1);
    const roundOf = (number) => `pages/start/${section}-round-${number}`;
    const draw = async (number) => {
      await mkdir(join(made.folder, roundOf(number)), { recursive: true });
      const html = `<section data-section="${section}" data-name="Neu"><h2>Weg ${number}</h2></section>`;
      await writeFile(join(made.folder, roundOf(number), 'a.html'), html);
      await writeFile(join(made.folder, roundOf(number), 'a.css'), '');
      await writeFile(
        join(made.folder, roundOf(number), 'a.json'),
        JSON.stringify({ name: `Weg ${number}`, why: 'Weil.' }),
      );
    };
    await draw(1);
    const copy = `${made.folder}-shown`;
    t.after(() => rm(copy, { recursive: true, force: true }));
    await cp(made.folder, copy, { recursive: true });
    await draw(2);
    const place = { round: 1, id: 'a', section, pageId: 'start' };
    assert.equal(await isPlaceRewritten(made.folder, copy, place), true);
    assert.equal(await isPlaceRewritten(made.folder, copy, { ...place, inWork: [2] }), false);

    const openRounds = async () =>
      (await startStateOf(made.folder, { pageId: 'start' })).sectionRounds
        .filter((round) => round.section === section)
        .map(({ number }) => number);
    assert.deepEqual(await openRounds(), [1, 2]);
    await adoptOption(made.folder, { ...place, step: 'startseite', inWork: [2] });
    assert.deepEqual(await openRounds(), [2]);
    await adoptOption(made.folder, { ...place, step: 'startseite', round: 2 });
    assert.deepEqual(await openRounds(), []);
  });
