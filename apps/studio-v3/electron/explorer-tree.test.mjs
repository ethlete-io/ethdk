import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { writeSplitStartPage } from './fixtures/split-parts-page.mjs';
import {
  boardGroupsOf,
  boardItemNameOf,
  boardTargetOf,
  boardValueOf,
  explorerOf,
  markForRounds,
  pickedComponentOf,
  renderedSectionsByFileOf,
  renderedSectionsUnionOf,
  selectedNodeOf,
  withRenderedSectionsOf,
} from '../src/app/explorer-tree.ts';
import { adoptOption } from './adopt.mjs';
import { startStateOf, stepOf } from './product-state.mjs';
import { storeBase } from './sdk-base.mjs';
import { splitOf } from './split-start-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-explorer-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = async (name, adopted) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), JSON.stringify({ name }));
  writeFileSync(join(folder, 'start', 'questions.json'), '{ "step": "startseite", "questions": [] }');
  for (const [file, step] of adopted) {
    copyFileSync(fixture(file), join(folder, 'start', file));
    if (step === 'logo') {
      for (const id of ['a', 'b', 'c']) {
        copyFileSync(fixture('logo-round-1-a.svg'), join(folder, 'start', `logo-round-1-${id}.svg`));
      }
    }
    await adoptOption(folder, { step, round: 1, id: 'a' });
  }

  return folder;
};

const treeOf = async (folder) => explorerOf(await stepOf(folder), await startStateOf(folder));

const statesOf = (groups) =>
  Object.fromEntries(groups.flatMap((group) => group.nodes.map((node) => [node.step, node.state])));

const home = { key: 'kino', pageId: 'start' };
const away = { key: 'baeckerei', pageId: 'start' };
const hero = { kind: 'section', targetId: 'hero', number: 1 };
const card = { kind: 'component', targetId: 'filmkarte', number: 1 };
const menu = { kind: 'section', targetId: 'sortiment', number: 1 };

const visitPages = () => {
  const seenByPage = new Map();
  let previous;

  return (scope, rounds, step = 'startseite') => {
    const source = { scope, step, rounds, renamesBefore: 0 };
    const value = markForRounds({ ...source, seenByPage }, previous);
    previous = { source, value };

    return value;
  };
};

for (const round of [{ ...hero, number: 2 }, card]) {
  test(`a new ${round.kind} round opens the same way after a product switch as on the same page`, () => {
    const stay = visitPages();
    stay(home, [hero]);
    const stayed = stay(home, [hero, round]);
    const expected =
      round.kind === 'section'
        ? { ...home, section: round.targetId }
        : { ...home, id: round.targetId, renamesBefore: 0, from: null };
    assert.deepEqual(stayed.place, expected);

    const visit = visitPages();
    visit(home, [hero]);
    assert.equal(visit(away, [menu]).place, null);
    const returned = visit(home, [hero, round]);
    assert.deepEqual(returned.place, stayed.place);
    assert.deepEqual(returned.shownSection, stayed.shownSection);

    visit(away, [menu]);
    const revisited = visit(home, [hero, round]);
    assert.equal(revisited.place, null);
    assert.equal(revisited.shownSection, null);
  });
}

test('only the return that finds a new round asks for it to be put in view, until that is done', () => {
  const seenByPage = new Map();
  let previous;
  const visit = (scope, rounds) => {
    const source = { scope, step: 'startseite', rounds, renamesBefore: 0 };
    previous = { source, value: markForRounds({ ...source, seenByPage }, previous) };

    return previous.value.returnedTo;
  };
  assert.equal(visit(home, [hero]), null, 'the first opening');
  assert.equal(visit(home, [hero, card]), null, 'a round that comes while the person watches');
  assert.equal(visit(away, [menu]), null);
  assert.equal(visit(home, [hero, card]), null, 'a return without a new round');
  visit(away, [menu]);
  assert.deepEqual(visit(home, [hero, card, menu]), menu);
  assert.deepEqual(visit(home, [hero, card, menu]), menu, 'a change of the page before the view has moved');
  previous.value = { ...previous.value, returnedTo: null };
  assert.equal(visit(home, [hero, card, menu]), null, 'the view has moved');
  visit(away, [menu]);
  assert.equal(visit(home, [hero, card, menu]), null, 'a later return');

  visit(away, [menu]);
  assert.deepEqual(visit(home, [hero, card, menu, { ...hero, number: 2 }]), { ...hero, number: 2 });
  assert.equal(visit(away, [menu]), null, 'the person left before the view moved');
  assert.equal(visit(home, [hero, card, menu, { ...hero, number: 2 }]), null);
});

test('a first visit and a return with the same rounds leave the page marked', () => {
  const visit = visitPages();
  assert.equal(visit(home, [hero, card]).place, null);
  assert.equal(visit(away, [menu]).place, null);
  assert.equal(visit(home, [hero, card]).place, null);
});

for (const round of [hero, card])
  test(`the first opening of a page marks its open ${round.kind} round as soon as the page is read, without a jump to it`, () => {
    const visit = visitPages();
    visit(null, null, 'start');
    assert.equal(visit(home, null).place, null);
    const opened = visit(home, [round]);
    assert.deepEqual(
      opened.place,
      round.kind === 'section'
        ? { ...home, section: round.targetId }
        : { ...home, id: round.targetId, renamesBefore: 0, from: null },
    );
    assert.deepEqual(opened.shownSection, round.kind === 'section' ? { ...home, section: round.targetId } : null);
    assert.equal(opened.returnedTo, null);

    visit(away, [menu]);
    assert.equal(visit(home, null).place, null);
    assert.equal(visit(home, [round]).place, null, 'a return without a new round');
  });

test('a page that was read on another step opens without a mark, a place the person opened meanwhile stays', () => {
  const visit = visitPages();
  visit(home, null, 'logo');
  assert.equal(visit(home, [hero], 'logo').place, null);
  assert.equal(visit(home, [hero]).place, null);

  const source = { scope: home, step: 'startseite', rounds: null, renamesBefore: 0 };
  const place = { ...home, section: 'fuss' };
  const seenByPage = new Map();
  const opened = markForRounds({ ...source, seenByPage });
  const read = markForRounds({ ...source, rounds: [hero], seenByPage }, { source, value: { ...opened, place } });
  assert.deepEqual(read.place, place);
});

test('a round opened on another page stays asked for while the page the person leaves changes', () => {
  const seenByPage = new Map();
  const away = { ...home, pageId: 'zweite' };
  const at = (scope, rounds) => ({ scope, step: 'startseite', rounds, renamesBefore: 0, seenByPage });
  const asked = { ...home, section: 'verein' };
  const left = at(away, []);
  const clicked = { ...markForRounds(left), place: asked, shownSection: asked };
  const changed = at(away, []);
  const waiting = markForRounds(changed, { source: left, value: clicked });
  const opened = markForRounds(at(home, [hero]), { source: changed, value: waiting });
  assert.deepEqual(opened.place, asked);
  assert.deepEqual(opened.shownSection, asked);
});

test('another page in a visited product has its own round history', () => {
  const visit = visitPages();
  const credits = { ...home, pageId: 'credits' };
  visit(home, [hero]);
  assert.equal(visit(credits, [card]).place, null);
  assert.equal(visit(home, [hero]).place, null);
  const returned = visit(credits, [card, menu]);
  assert.deepEqual(returned.place, { ...credits, section: menu.targetId });
});

test('a place the person opens on the way back wins over the new round', () => {
  const seenByPage = new Map();
  const at = (scope, rounds) => ({ scope, step: 'startseite', rounds, renamesBefore: 0 });
  const before = markForRounds({ ...at(home, [hero]), seenByPage });
  const elsewhere = markForRounds({ ...at(away, [menu]), seenByPage }, { source: at(home, [hero]), value: before });
  const place = { ...home, section: 'fuss' };
  const returned = markForRounds(
    { ...at(home, [hero, card]), seenByPage },
    { source: at(away, [menu]), value: { ...elsewhere, place } },
  );
  assert.deepEqual(returned.place, place);
});

test('a return waits for its own loaded rounds and page step', () => {
  const visit = visitPages();
  visit(home, [hero]);
  visit(away, [menu]);
  assert.equal(visit(null, [menu]).place, null);
  assert.equal(visit(home, [hero, card], 'logo').place, null);
  assert.equal(visit(home, []).place, null);

  const returned = visit(home, [card, hero]);
  assert.deepEqual(returned.place, { ...home, id: card.targetId, renamesBefore: 0, from: null });
});

test('before the first page is picked the explorer has the logo and the start page only', async () => {
  const folder = await productWith('mitte', []);
  copyFileSync(fixture('logo-round-1.json'), join(folder, 'start', 'logo-round-1.json'));

  const groups = await treeOf(folder);

  assert.deepEqual(
    groups.map((group) => group.name),
    ['Foundations', 'Seiten'],
  );
  assert.deepEqual(statesOf(groups), {
    logo: 'running',
    startseite: 'open',
  });
});

test('during Start and Fragen the Logo node runs and nothing is done', async () => {
  const folder = join(project, 'neu');
  mkdirSync(join(folder, 'start'), { recursive: true });
  writeFileSync(join(folder, 'product.json'), '{ "name": "Neu" }');
  writeFileSync(join(folder, 'start', 'questions.json'), '{ "step": "fragen", "questions": [] }');

  const groups = await treeOf(folder);

  assert.equal(statesOf(groups).logo, 'running');
  assert.ok(groups[0].nodes.slice(1).every((node) => node.state === 'open'));
  assert.equal(selectedNodeOf(groups, 'fragen'), 'logo');
});

test('a reopen restores a done or running node and falls back to the running one otherwise', async () => {
  const groups = await treeOf(join(project, 'mitte'));

  assert.equal(selectedNodeOf(groups, 'farben'), 'logo');
  assert.equal(selectedNodeOf(groups, 'logo'), 'logo');
  assert.equal(selectedNodeOf(groups, 'startseite'), 'logo');
  assert.equal(selectedNodeOf(groups, null), 'logo');
});

test('after the logo is picked the Startseite node under Seiten runs', async () => {
  const folder = await productWith('fertig', [['logo-round-1.json', 'logo']]);

  const groups = await treeOf(folder);

  assert.equal(await stepOf(folder), 'startseite');
  assert.deepEqual(
    groups.map((group) => group.name),
    ['Foundations', 'Seiten'],
  );
  assert.deepEqual(groups[1].nodes, [
    { step: 'startseite', name: 'Startseite', state: 'running', result: null, sections: [], elements: [] },
  ]);
  assert.ok(
    groups
      .slice(0, 1)
      .flatMap((group) => group.nodes)
      .every((node) => node.state === 'done'),
  );
  assert.equal(selectedNodeOf(groups, null), 'startseite');
  assert.equal(selectedNodeOf(groups, 'logo'), 'logo');
});

test('the written start page draft fills the Startseite node', async () => {
  const folder = join(project, 'fertig');
  writeSplitStartPage(folder);

  const state = await startStateOf(folder);
  const groups = explorerOf(await stepOf(folder), state);

  assert.deepEqual(state.errors, []);
  assert.equal(state.page.sections[0].id, 'header');
  assert.deepEqual(
    { ...groups[1].nodes[0], components: [], elements: groups[1].nodes[0].elements.map((element) => element.state) },
    {
      step: 'startseite',
      pageId: 'start',
      name: 'Startseite',
      state: 'done',
      result: 'Fertig',
      sections: [],
      elements: ['done', 'done', 'done', 'done', 'done', 'done', 'done'],
      components: [],
    },
  );
  assert.equal(selectedNodeOf(groups, null), 'startseite');
});

test('the board groups list the data sets, a picture has its row in „Aufbau“ alone', () => {
  assert.deepEqual(
    boardGroupsOf({ images: [{ id: 'hof', label: 'Hof' }], dataSets: [{ id: 'orte', name: 'Orte', uses: [{}] }] }),
    [{ id: 'daten', name: 'Daten', items: [{ id: 'orte', name: 'Orte' }] }],
  );
});

test('a board names the item it shows', () => {
  const sources = {
    images: [
      { id: 'hof', label: 'Hof' },
      { id: 'ohne-label', label: '' },
    ],
    dataSets: [{ id: 'orte', name: 'Orte', uses: [{}] }],
    principles: ['Ruhig'],
  };
  const nameOf = (view, id) => boardItemNameOf({ view, id }, sources);
  assert.equal(nameOf('bilder', 'hof'), 'Hof');
  assert.equal(nameOf('bilder', 'ohne-label'), 'ohne-label');
  assert.equal(nameOf('daten', 'orte'), 'Orte');
  assert.equal(nameOf('grundsaetze', '1'), 'Ruhig');
  assert.equal(nameOf('bilder', null), null);
});

test('a board group without an item is left out', () => {
  const groups = boardGroupsOf({ dataSets: [], principles: ['Ruhig'] });

  assert.deepEqual(
    groups.map((group) => group.id),
    ['grundsaetze'],
  );
  assert.deepEqual(boardGroupsOf({ dataSets: [] }), []);
});

test('a board tree value round-trips to its view and item, other values are no board target', () => {
  assert.deepEqual(boardTargetOf(boardValueOf({ view: 'bilder', id: null })), { view: 'bilder', id: null });
  assert.deepEqual(boardTargetOf(boardValueOf({ view: 'daten', id: 'serien' })), { view: 'daten', id: 'serien' });
  assert.equal(boardTargetOf('startseite'), null);
  assert.equal(boardTargetOf('board:unbekannt'), null);
});

test('the real case lists its data sets in the tree group', async () => {
  const copy = copyOfCase('STUDIO_V3_EXPLORER_CASE', 'studio-v3-explorer-case-');
  after(() => rmSync(copy, { recursive: true, force: true }));
  const state = await startStateOf(join(copy, '.ethlete', 'design', 'tomflix'));
  const groups = boardGroupsOf({ dataSets: state.dataSets });

  assert.deepEqual(
    groups.map((group) => [group.id, group.items.length]),
    [['daten', 5]],
  );
  assert.deepEqual(
    groups[0].items.map((item) => item.id),
    ['filmabend', 'highlights', 'lieblingsfilme', 'neu-im-regal', 'serien'],
  );
});

test('a section or element that exists on one device only carries that device to its row', async () => {
  const folder = join(project, 'nur-ein-geraet');
  cpSync(fixture('b1979-ref-startseite/.ethlete/design/tomflix'), folder, { recursive: true });
  await storeBase(project, 'nur-ein-geraet', 'sdk');
  const [html, css] = ['page.html', 'page.css'].map((file) =>
    readFileSync(fixture(`b1989-per-breakpoint/${file}`), 'utf8'),
  );
  rmSync(join(folder, 'pages', 'start'), { recursive: true });
  for (const [path, text] of Object.entries(splitOf({ html, css, source: null }, {}).files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  const state = await startStateOf(folder);
  const [, pages] = explorerOf(await stepOf(folder), state);

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    pages.nodes[0].elements.map(({ id, only }) => [id, only]),
    [
      ['kopfzeile', undefined],
      ['buehne', undefined],
      ['finden', undefined],
      ['neu', undefined],
      ['fusszeile', undefined],
      ['leiste', 'phone'],
    ],
  );

  const split = {
    sections: [
      { id: 'kopf', name: 'Kopf', only: 'desktop' },
      { id: 'liste', name: 'Liste' },
    ],
    replies: [],
    split: true,
    components: [],
  };
  const [, devices] = explorerOf('startseite', {
    page: split,
    pages: [{ id: 'start', name: 'Startseite', page: split }],
  });
  assert.deepEqual(
    devices.nodes[0].elements.map(({ id, only }) => [id, only]),
    [
      ['kopf', 'desktop'],
      ['liste', undefined],
    ],
  );
});

test('a section read of the page a frame showed before is not taken for the page it shows now', () => {
  const start = 'pages/start/page.component.ts';
  const team = 'pages/team/page.component.ts';
  const frames = [
    { id: 'page:desktop', device: 'desktop', page: { component: { file: team } } },
    { id: 'page:phone', device: 'phone', page: { component: { file: team } } },
  ];
  const readOf = (file, id) => ({ file, sections: [{ id, name: id }], error: null });

  assert.deepEqual(
    renderedSectionsByFileOf(frames, {
      'page:desktop': readOf(start, 'spieltag'),
      'page:phone': readOf(start, 'spieltag'),
    }),
    {},
  );
  assert.deepEqual(
    renderedSectionsByFileOf(frames, {
      'page:desktop': readOf(team, 'kader'),
      'page:phone': readOf(start, 'spieltag'),
    }),
    { [team]: [{ id: 'kader', name: 'kader' }] },
  );
});

test('the rendered sections of a component page replace its source sections by file; the desktop order leads and a phone-only section follows its predecessor', () => {
  const desktop = [
    { id: 'kopf', name: 'Kopf' },
    { id: 'band-a', name: 'Band A' },
    { id: 'fuss', name: 'Fuss' },
  ];
  const phone = [
    { id: 'kopf', name: 'Kopf' },
    { id: 'menue', name: 'Menü', only: 'phone' },
    { id: 'fuss', name: 'Fuss' },
  ];
  const union = renderedSectionsUnionOf([desktop, phone]);
  assert.deepEqual(
    union.map(({ id }) => id),
    ['kopf', 'menue', 'band-a', 'fuss'],
  );

  const component = { file: '/p/page.component.ts', unknownElements: [] };
  const page = { sections: [{ id: 'kopf', name: 'Kopf' }], replies: [], component };
  const plain = { sections: [{ id: 'x', name: 'X' }], replies: [] };
  const chat = {
    page,
    pages: [
      { id: 'start', name: 'Start', page },
      { id: 'b', name: 'B', page: plain },
    ],
  };
  const shown = withRenderedSectionsOf(chat, { [component.file]: union });
  assert.deepEqual(
    shown.page.sections.map(({ id }) => id),
    ['kopf', 'menue', 'band-a', 'fuss'],
  );
  assert.equal(shown.pages[0].page.sections.length, 4);
  assert.equal(shown.pages[1], chat.pages[1], 'a page without a component keeps its source sections');
  assert.equal(withRenderedSectionsOf(chat, {}), chat, 'nothing rendered keeps the chat');
  assert.equal(withRenderedSectionsOf(shown, { [component.file]: union }), shown, 'the same sections keep the chat');
});

test('a picked component is found under its new id after every naming since the pick', () => {
  const idOf = (ids, id, renames) =>
    pickedComponentOf(
      ids.map((candidate) => ({ id: candidate })),
      { id, renames },
    )?.id;
  const first = { 'components/karte': 'angebot', 'components/karte.text': 'preis' };
  const second = { 'components/angebot': 'tagesangebot' };

  assert.equal(idOf(['angebot', 'zeile'], 'karte', [first]), 'angebot');
  assert.equal(idOf(['tagesangebot'], 'karte', [first, second]), 'tagesangebot');
  assert.equal(idOf(['karte', 'angebot'], 'karte', []), 'karte', 'a pick after the naming means the id it names');
  assert.equal(idOf(['karte'], 'karte', [first]), 'karte', 'the names are not written yet');
  assert.equal(
    idOf(['karte', 'angebot'], 'karte', [{ 'components/karte': 'angebot', 'components/angebot': 'karte' }]),
    'angebot',
  );
  assert.equal(idOf(['zeile'], 'karte', [first]), undefined);
});
