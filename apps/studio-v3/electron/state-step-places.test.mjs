import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { startStateOf } from './product-state.mjs';
import { placesOfStep, placeTextsIn, steppedSectionsOf } from './step-places.mjs';

const PAGE = 'pages/start/page.html';
const PAGE_CSS = 'pages/start/page.css';
const PLAIN = 'einzeln';
const FURTHER = { lagerleitstand: 'auftraege', tischlerei: 'leistungen' };

const splitProduct = async (folder, { id, section, component }) => {
  const { files, dir } = await writeSectionPick(folder, { name: id, section, piece: component }, { replaces: true });
  await rm(join(folder, dir), { recursive: true });
  const { tag } = JSON.parse(files[`components/${component}/${component}.json`]);
  await writeFiles(folder, {
    [PAGE]: `${files[PAGE]}<section data-section="${PLAIN}" data-name="Einzeln"><p>Allein</p><${tag} studio-component-${component}></${tag}></section>`,
  });
};

const changesOf = ({ section, component }) => [
  {
    what: 'the files of a split section',
    path: `elements/${section}/${section}.css`,
    edit: (text) => `${text}\n.vorher { color: red; }`,
    places: [section],
  },
  {
    what: 'the content of the page',
    path: PAGE,
    edit: (text) => text.replace('Allein', 'Allein hier'),
    places: [PLAIN],
  },
  {
    what: 'a component',
    path: `components/${component}/${component}.css`,
    edit: (text) => `${text}\n.vorher { color: red; }`,
    places: [component, PLAIN, section],
  },
];

const placeNamesOf = (before, after) =>
  placesOfStep(before, after)
    .map(({ section }) => section)
    .sort();

for (const one of CASES) {
  const further = FURTHER[one.id];

  test(`${one.id}: the places of a step are those whose text or whose used parts and foundations it changed`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-step-places-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await splitProduct(folder, one);
    await writeFiles(folder, {
      'pages/zweite/content.html': `<section data-section="${further}"><p>Zwei</p></section>`,
      'pages/zweite/content.css': '',
      'elements/fremd/fremd.html': '<p>Fremd</p>',
      'foundations/spacing/eigen.css': ':root { --eigen-kern: 1px; --eigen: calc(var(--eigen-kern) * 2); }',
      [`elements/${further}/${further}.css`]: 'p { margin: var(--eigen); }',
    });
    const changed = async (path, edit) => {
      const file = join(folder, path);
      const [text, before] = [await readFile(file, 'utf8'), placeTextsIn(folder)];
      await writeFile(file, edit(text));
      const after = placeTextsIn(folder);
      await writeFile(file, text);

      return { names: placeNamesOf(before, after), places: placesOfStep(before, after) };
    };
    for (const { path, edit, places } of changesOf(one))
      assert.deepEqual((await changed(path, edit)).names, [...places].sort(), path);
    const { places } = await changed('pages/zweite/content.html', (text) => text.replace('Zwei', 'Drei'));
    assert.deepEqual(
      places.map(({ pageId, section }) => [pageId, section]),
      [['zweite', further]],
    );
    const core = await changed('foundations/spacing/eigen.css', (text) => text.replace('1px', '3px'));
    assert.deepEqual(
      core.places.map(({ pageId, section }) => [pageId, section]),
      [['start', further]],
    );
    const plain = await changed(PAGE, (text) => `<div>${text}</div>`);
    assert.deepEqual(plain.names, []);
  });

  for (const { what, path, edit, places } of changesOf(one))
    test(`${one.id}: an undo of ${what} beside a turn offers its direct changes of the same place, one of another section lands`, async (t) => {
      const studio = await begun(t, one, { isOpen: false, add: (folder) => splitProduct(folder, one) });
      await studio.open('chat');
      const read = (file) => readFile(join(studio.folder, file), 'utf8');
      const target = places.at(-1);
      const base = await read(path);
      await studio.turn('vorher', { [path]: edit(base) });
      assert.equal(await read(path), edit(base));

      await studio.close('chat');
      const asked = (await studio.chats()).length;
      studio.events.length = 0;
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      const drawn = async (section) => {
        const own = `elements/${section}/${section}`;
        const html = section === PLAIN ? '<p>Allein</p>' : await read(`${own}.html`);
        const source = await read(`${own}.component.ts`).catch(() => null);
        const round = `pages/start/${section}-round-1/direkt`;
        await writeFiles(studio.folder, {
          [`${round}.html`]: `${html}\n<p>Direkt</p>`,
          [`${round}.css`]: section === PLAIN ? '' : await read(`${own}.css`),
          ...(source === null ? {} : { [`${round}.component.ts`]: source }),
          [`${round}.json`]: JSON.stringify({ name: 'Direkt', why: 'Weil.', direct: true }),
        });
      };
      await drawn(target);
      assert.equal((await studio.call('state:undo')).redo, true);
      assert.equal(await read(path), base);
      await drawn(further);
      await studio.open('chat');
      await studio.idle();
      await studio.settled();

      assert.match(await read(`elements/${further}/${further}.html`), /Direkt/u);
      assert.doesNotMatch(await read(target === PLAIN ? PAGE : `elements/${target}/${target}.html`), /Direkt/u);
      assert.deepEqual(
        (await startStateOf(studio.folder)).sectionRounds.map(({ section, direct }) => [section, !!direct]),
        [[target, false]],
      );
    });
}

for (const one of CASES)
  test(`${one.id}: picking plain markup leads to its section when rules leave the page CSS`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-step-places-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await splitProduct(folder, one);
    const page = await readFile(join(folder, PAGE), 'utf8');
    const target = `${one.section}-einzeln`;
    const round = `pages/start/${target}-round-1/fresh`;
    const css = '.steht { padding: 2px; }\n.nur-hier { margin: 3px; }\n';
    await writeFiles(folder, {
      [PAGE]: `${page.replace('<p>Allein', '<p class="steht">Allein')}<section data-section="${target}" data-name="Zweiter Bereich"><p class="nur-hier">Vorher</p></section>`,
      [PAGE_CSS]: css,
      'pages/start/changes.json': JSON.stringify({ asked: [target] }),
      [`${round}.json`]: JSON.stringify({ name: 'Anders', why: 'Weil.' }),
      [`${round}.html`]: '<h2>Nachher</h2>',
      [`${round}.css`]: ':host { display: block; }',
    });
    const before = placeTextsIn(folder);
    await writeFile(join(folder, PAGE_CSS), css.replace('3px', '5px'));
    const cssOnly = placeTextsIn(folder);
    assert.deepEqual(steppedSectionsOf(before, cssOnly, { pageId: 'start', changed: [PAGE_CSS] }), [PLAIN, target]);
    await writeFile(join(folder, PAGE_CSS), css);

    await adoptOption(folder, { step: 'startseite', section: target, round: 1, id: 'fresh', pageId: 'start' });
    const after = placeTextsIn(folder);
    const pickedCss = await readFile(join(folder, PAGE_CSS), 'utf8');
    assert.doesNotMatch(pickedCss, /nur-hier/u);
    assert.match(pickedCss, /steht/u);
    const changedPlaces = placeNamesOf(before, after);
    assert.ok(changedPlaces.includes(PLAIN));
    assert.ok(changedPlaces.includes(target));

    const step = { pageId: 'start', changed: [PAGE, PAGE_CSS] };
    assert.deepEqual(steppedSectionsOf(after, before, step), [target], 'undo');
    assert.deepEqual(steppedSectionsOf(before, after, step), [target], 'redo');
  });

for (const one of CASES)
  test(`${one.id}: a step leads to the sections it changed, a foundation or the whole page to none`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-step-places-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await splitProduct(folder, one);
    const before = placeTextsIn(folder);
    const all = [...before.values()].filter(({ place }) => place.isOnPage).map(({ place }) => place.section);
    const withChanged = (sections) =>
      new Map([...before].map(([key, at]) => [key, sections.includes(at.place.section) ? { ...at, text: 'neu' } : at]));
    const steppedOf = (sections, { pageId = 'start', changed = ['elements/eins/eins.css'] } = {}) =>
      steppedSectionsOf(before, withChanged(sections), { pageId, changed });
    const last = all.at(-1);

    assert.ok(all.length > 1);
    assert.deepEqual(steppedOf([last]), [last]);
    assert.deepEqual(steppedOf([last], { pageId: 'zweite' }), []);
    assert.deepEqual(steppedOf([last], { changed: ['elements/eins/eins.css', 'foundations/colors/colors.css'] }), []);
    assert.deepEqual(steppedOf(all), []);
    assert.deepEqual(steppedOf([]), []);
  });
