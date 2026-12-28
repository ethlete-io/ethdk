import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDirect, adoptOption } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { openLinksLineOf } from './page-links.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const PRODUCTS = {
  tischlerei: ['Gleich wissen, wie lange es dauert', 'Herausfinden, welches Holz zu mir passt', 'Anrufen'],
  lagerleitstand: ['Sofort sehen, ob heute etwas klemmt', 'Den Versand vergleichen', 'Nach Schicht filtern'],
};

const variantOf = (dir, id, meta, html) => ({
  [`${dir}/${id}.json`]: JSON.stringify({ name: `Weg ${id}`, why: 'Weil.', recommended: id === 'a', ...meta }),
  [`${dir}/${id}.html`]: html,
});
const pageOf = (id) => `<main><section data-section="inhalt" data-name="Inhalt"><h1>Seite ${id}</h1></section></main>`;

const productOf = async (t, name) => {
  const wishes = PRODUCTS[name];
  const folder = join(await mkdtemp(join(tmpdir(), 'studio-wishes-met-')), name);
  t.after(() => rm(join(folder, '..'), { recursive: true, force: true }));
  const round = 'pages/start/layouts-round-1';
  await writeFiles(folder, {
    'product.json': JSON.stringify({ name }),
    'start/brief.json': JSON.stringify({ idea: name, wishes: wishes.map((text) => ({ text, met: false })) }),
    ...variantOf(round, 'a', { meets: [` ${wishes[0]} `, 'Nie gewünscht', 7] }, pageOf('a')),
    ...variantOf(round, 'b', { meets: [wishes[1]] }, pageOf('b')),
    ...variantOf(round, 'c', { meets: 'alles' }, pageOf('c')),
  });
  const pick = (id, more) => adoptOption(folder, { step: 'startseite', round: 1, id, ...more });
  const open = async () => (await startStateOf(folder)).openWishes;

  return { folder, wishes, pick, open };
};

for (const name of Object.keys(PRODUCTS)) {
  test(`${name}: a control that leads nowhere yet is no fault, keeps its wish open and stays known after the pick`, async (t) => {
    const { folder, wishes, pick, open } = await productOf(t, name);
    const control = '<button type="button" data-page="spaeter">Mehr dazu</button>';
    await writeFile(join(folder, 'pages/start/layouts-round-1/a.html'), pageOf('a').replace('</h1>', `$&${control}`));
    assert.deepEqual(roundFindingsOf({ state: await startStateOf(folder) }), []);
    await pick('a');
    assert.deepEqual(await open(), wishes.slice(1));
    assert.deepEqual(roundFindingsOf({ state: await startStateOf(folder) }), []);
    assert.equal(openLinksLineOf(folder), 'Links ohne Seite: elements/inhalt/inhalt.html.');
  });

  test(`${name}: only the picked page meets its wishes, and undo of the pick opens them again`, async (t) => {
    const { folder, wishes, pick, open } = await productOf(t, name);
    const brief = await readFile(join(folder, 'start/brief.json'), 'utf8');
    const back = await keptIn(t, folder);
    assert.deepEqual(await open(), wishes);
    await pick('a');
    assert.deepEqual(await open(), wishes.slice(1));
    await back();
    assert.equal(await readFile(join(folder, 'start/brief.json'), 'utf8'), brief);
    await pick('b');
    assert.deepEqual(await open(), [wishes[0], wishes[2]]);
    await back();
    await pick('c');
    assert.deepEqual(await open(), wishes);
  });

  test(`${name}: a section, a direct change and a further page meet theirs when they are taken`, async (t) => {
    const { folder, wishes, pick, open } = await productOf(t, name);
    await pick('c');
    const dir = 'pages/start/inhalt-round-1';
    await writeFiles(folder, {
      ...variantOf(dir, 'a', { meets: [wishes[0]] }, '<h1>Eins</h1>'),
      ...variantOf(dir, 'b', { meets: [] }, '<h1>Zwei</h1>'),
    });
    assert.deepEqual(await open(), wishes);
    await pick('a', { section: 'inhalt' });
    assert.deepEqual(await open(), wishes.slice(1));

    const direct = { direct: true, recommended: undefined, meets: [wishes[1]] };
    await writeFiles(folder, variantOf('pages/start/inhalt-round-2', 'a', direct, '<h1>Drei</h1>'));
    const round = (await startStateOf(folder)).sectionRounds.find(({ number }) => number === 2);
    assert.ok(await adoptDirect(folder, { pageId: 'start', round, change: null, isOpen: false }));
    assert.deepEqual(await open(), wishes.slice(2));

    const further = { meets: [wishes[2]], page: { name: 'Weiter' } };
    const content = '<section data-section="mehr" data-name="Mehr"><p>Mehr</p></section>';
    await writeFiles(folder, variantOf('pages/weiter/layouts-round-1', 'a', further, content));
    assert.deepEqual(await open(), wishes.slice(2));
    await pick('a', { pageId: 'weiter' });
    assert.deepEqual(await open(), []);
  });

  test(`${name}: a pick from the shown copy keeps what the product's brief got meanwhile`, async (t) => {
    const { folder, wishes, pick } = await productOf(t, name);
    const into = join(folder, '..', 'ziel');
    await writeFiles(into, { 'product.json': JSON.stringify({ name }) });
    const stored = { idea: 'Neu', principles: ['Ruhig'], wishes: wishes.map((text) => ({ text, met: false })) };
    await writeFile(join(folder, 'start/brief.json'), JSON.stringify({ ...stored, idea: 'Alt', principles: [] }));
    await writeFiles(into, { 'start/brief.json': JSON.stringify(stored) });
    await pick('a', { into });
    const { wishes: after, ...rest } = JSON.parse(await readFile(join(into, 'start/brief.json'), 'utf8'));
    assert.deepEqual(rest, { idea: 'Neu', principles: ['Ruhig'] });
    assert.deepEqual(
      after.map(({ met }) => met),
      [true, false, false],
    );
  });
}
