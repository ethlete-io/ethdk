import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  answeredTargetOf,
  changeComponentRepliesOf,
  changeRepliesOf,
  newSectionRoundsOf,
  framePickOf,
  markedSectionOf,
  markForRounds,
  noteSendOf,
  replaceContextOf,
  replaceWishOf,
  sectionContextOf,
  sectionEventOf,
  sectionRoundsOf,
  sectionToolsOf,
} from '../src/app/explorer-tree.ts';
import { rectHolds, roundHeadingOf } from '../src/app/canvas-layout.ts';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { layoutRoundFixtureData } from './fixtures/layout-round.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { PICKS } from './fixtures/section-pick.mjs';

const SECTIONS = [
  ['header', 'header', 'Kopf'],
  ['hero', 'section', 'Bühne'],
  ['vorteile', 'section', 'Vorteile'],
  ['sorten', 'section', 'Produkte'],
  ['fragen', 'section', 'Fragen'],
  ['newsletter', 'section', 'Newsletter'],
  ['footer', 'footer', 'Fuß'],
];

const splitFixture = async (sections = SECTIONS) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-change-mode-'));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, {
    'pages/start/page.html': sections
      .map(([id, tag, name]) => `<${tag} studio-element-${id} data-section="${id}" data-name="${name}"></${tag}>`)
      .join('\n'),
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    ...Object.fromEntries(
      sections.flatMap(([id, tag, name]) => [
        [`elements/${id}/${id}.json`, JSON.stringify({ name, page: 'start', tag })],
        [`elements/${id}/${id}.html`, `<p>${name}</p>`],
        [`elements/${id}/${id}.css`, ''],
      ]),
    ),
  });
  askAbout(product, ['header']);
  const dir = join(product, 'pages', 'start', 'header-round-1');
  await mkdir(dir);
  for (const { id, data } of layoutRoundFixtureData('header-round-1')) {
    await writeFile(join(dir, `${id}.json`), JSON.stringify({ ...data, section: { name: data.section.name } }));
    await writeFile(join(dir, `${id}.html`), `<p>${data.name}</p>`);
    await writeFile(join(dir, `${id}.css`), ':host { display: block; }');
  }
  const state = await startStateOf(product);
  await rm(root, { recursive: true, force: true });

  return { page: state.page, headerRound: state.sectionRounds[0] };
};

const { page, headerRound } = await splitFixture();
const { page: headerOnlyPage } = await splitFixture(SECTIONS.slice(0, 1));
const header = page.sections[0];
const hero = page.sections[1];
const footer = page.sections.at(-1);
const replaceRound = {
  section: 'hero',
  replace: true,
  number: 2,
  note: 'Anderes statt Bühne',
  replies: ['Ruhiger'],
  alternatives: [
    {
      ...headerRound.alternatives[0],
      id: 'a',
      name: 'Vorteile oben',
      recommended: true,
      section: { ...headerRound.alternatives[0].section, name: 'Vorteile oben' },
    },
    {
      ...headerRound.alternatives[1],
      id: 'b',
      name: 'Stimmen',
      recommended: false,
      section: { ...headerRound.alternatives[1].section, name: 'Stimmen' },
    },
    {
      ...headerRound.alternatives[2],
      id: 'c',
      name: 'Produkte',
      recommended: false,
      section: { ...headerRound.alternatives[2].section, name: 'Produkte' },
    },
  ],
};

test('the marked section is the picked one, any section of the page, or none', () => {
  assert.equal(markedSectionOf({ page, picked: 'sorten' }), 'sorten');
  assert.equal(markedSectionOf({ page, picked: null }), null);
  assert.equal(markedSectionOf({ page, picked: 'dropped' }), null);
});

test('a change-mode click on the page frame picks the section, never the whole frame', () => {
  const pageFrame = { page, round: null };

  assert.deepEqual(framePickOf({ changeMode: true, frame: pageFrame, section: 'hero' }), {
    kind: 'section',
    section: 'hero',
  });
  assert.deepEqual(framePickOf({ changeMode: true, frame: pageFrame, section: null }), { kind: 'none' });
  assert.deepEqual(framePickOf({ changeMode: true, frame: { page, round: 2 }, section: 'hero' }), { kind: 'frame' });
  assert.deepEqual(framePickOf({ changeMode: false, frame: pageFrame, section: 'hero' }), { kind: 'frame' });
});

test('moving stops at the page ends and the last section cannot be dropped', () => {
  assert.deepEqual(sectionToolsOf(page, header.id), { up: false, down: true, drop: true });
  assert.deepEqual(sectionToolsOf(page, hero.id), { up: true, down: true, drop: true });
  assert.deepEqual(sectionToolsOf(page, footer.id), { up: true, down: false, drop: true });
  assert.deepEqual(sectionToolsOf(headerOnlyPage, header.id), { up: false, down: false, drop: false });
  assert.equal(sectionToolsOf(page, 'dropped'), null);
});

test('move, drop and replace send the texts of the spec', () => {
  assert.equal(sectionEventOf({ page, section: hero, action: 'up' }), '„Bühne“ nach oben verschoben.');
  assert.equal(sectionEventOf({ page, section: hero, action: 'down' }), '„Bühne“ nach unten verschoben.');
  assert.equal(sectionEventOf({ page, section: hero, action: 'drop' }), '„Bühne“ weggelassen.');
  assert.deepEqual(replaceWishOf({ page, section: hero, wish: 'ein Aufruf zum Shop' }), {
    text: 'ein Aufruf zum Shop',
    lead: 'Bühne: Durch etwas anderes ersetzen. Stattdessen:',
    about: 'Startseite › Bühne',
    context: 'Startseite › Bühne › ersetzen',
    contextSection: 'hero',
  });
  assert.equal(replaceContextOf(page, hero), 'Startseite › Bühne › ersetzen');
});

test('a replace round renders each alternative with its own name under the section name', () => {
  const [shown] = sectionRoundsOf([headerRound, replaceRound], hero);

  assert.equal(shown.title, 'Bühne');
  assert.equal(shown.note, '');
  assert.deepEqual(
    shown.alternatives.map(({ section }) => [section.id, section.name]),
    [
      ['hero', 'Vorteile oben'],
      ['hero', 'Stimmen'],
      ['hero', 'Produkte'],
    ],
  );
  assert.equal(sectionRoundsOf([{ ...headerRound, note: '' }], header)[0].title, 'Kopf');
});

test('chips of a change round: Weiter an the recommended or selected alternative, Nichts davon, then replies', () => {
  const recommended = changeRepliesOf({ key: 'k', page, section: header, rounds: [headerRound], selected: null });

  assert.deepEqual(
    [...recommended.notes.map((note) => note.chip), ...recommended.texts],
    ['Weiter an „Mittig und ruhig“', 'Nichts davon', 'Weniger Punkte', 'Ohne Button', 'Logo mittig'],
  );
  assert.deepEqual(
    recommended.notes.map((note) => note.label),
    ['Was soll an „Mittig und ruhig“ anders werden?', 'Was stört dich an allen?'],
  );
  assert.equal(recommended.notes[0].context, 'Kopf „Mittig und ruhig“ aus Runde 1');
  assert.equal(recommended.notes[1].context, 'Startseite › Kopf');

  const selected = changeRepliesOf({
    key: 'k',
    page,
    section: header,
    rounds: [headerRound],
    selected: { round: 1, id: 'b', label: 'Kurz zum Kauf' },
  });
  assert.equal(selected.notes[0].chip, 'Weiter an „Kurz zum Kauf“');
});

test('chips of a replace round: Eigene Antwort instead of Weiter an', () => {
  const replies = changeRepliesOf({ key: 'k', page, section: hero, rounds: [replaceRound], selected: null });

  assert.deepEqual(
    [...replies.notes.map((note) => note.chip), ...replies.texts],
    ['Eigene Antwort', 'Nichts davon', 'Ruhiger'],
  );
  assert.equal(replies.notes[0].label, 'Was soll stattdessen hin?');
});

test('note fields send the texts of the spec', () => {
  const [further, none] = changeRepliesOf({
    key: 'k',
    page,
    section: header,
    rounds: [headerRound],
    selected: null,
  }).notes;
  const [instead] = changeRepliesOf({ key: 'k', page, section: hero, rounds: [replaceRound], selected: null }).notes;

  assert.deepEqual(noteSendOf(further, ' Mehr Luft '), { text: 'Mehr Luft', lead: 'Weiter an „Mittig und ruhig“:' });
  assert.equal(noteSendOf(further, ''), null);
  assert.deepEqual(noteSendOf(none, 'Zu laut'), { text: 'Zu laut', lead: 'Nichts davon:' });
  assert.equal(noteSendOf(none, ''), null);
  assert.deepEqual(noteSendOf(instead, 'Ein Video'), { text: 'Ein Video', lead: 'Stattdessen:' });
});

test('two sections of one name are told apart by a number, never an id, in context, events and replace request', () => {
  const twin = { ...page.sections.find((section) => section.id === 'fragen'), id: 'fragen-2' };
  const twinPage = { ...page, sections: [...page.sections, twin] };
  const first = twinPage.sections.find((section) => section.id === 'fragen');

  assert.equal(sectionContextOf(twinPage, first), 'Startseite › Fragen');
  assert.equal(sectionContextOf(twinPage, twin), 'Startseite › Fragen 2');
  assert.equal(sectionEventOf({ page: twinPage, section: twin, action: 'drop' }), '„Fragen 2“ weggelassen.');
  assert.equal(
    replaceWishOf({ page: twinPage, section: twin, wish: 'x' }).lead,
    'Fragen 2: Durch etwas anderes ersetzen. Stattdessen:',
  );
  assert.equal(sectionContextOf(page, first), 'Startseite › Fragen');
});

test('a section without a round offers no "Nichts davon" chip', () => {
  const replies = changeRepliesOf({ key: 'k', page, section: hero, rounds: [], selected: null });

  assert.deepEqual(replies.notes, []);
  assert.deepEqual(replies.texts, page.replies);
});

test('a shared section edge belongs to the lower section only', () => {
  const upper = { left: 0, right: 10, top: 0, bottom: 5 };
  const lower = { left: 0, right: 10, top: 5, bottom: 9 };

  assert.equal(rectHolds(upper, { x: 3, y: 5 }), false);
  assert.equal(rectHolds(lower, { x: 3, y: 5 }), true);
});

test('a section round heading names the round and the section, never the agent note', () => {
  const [noted] = sectionRoundsOf([replaceRound], hero);
  const [plain] = sectionRoundsOf([{ ...replaceRound, note: '' }], hero);
  assert.equal(roundHeadingOf(noted), 'Runde 2 · Bühne');
  assert.equal(roundHeadingOf(plain), 'Runde 2 · Bühne');
});

test('a component with the id of a section keeps its rounds apart from the section, and both from a new section after it', () => {
  const named = (note) => headerRound.alternatives.map((one) => ({ ...one, name: note }));
  const ofSection = { ...headerRound, section: hero.id, number: 1, alternatives: named('Abschnitt') };
  const ofComponent = { ...ofSection, component: true, number: 2, alternatives: named('Komponente') };
  const after = { ...ofSection, section: 'new-sections', after: true, number: 3, alternatives: named('Danach') };
  const rounds = [ofSection, ofComponent, after];
  const numbers = (shown) => shown.map(({ number }) => number);
  const chipsOf = (replies) => replies.notes.map(({ label }) => label).join(' ');

  assert.deepEqual(numbers(sectionRoundsOf(rounds, hero)), [1]);
  assert.deepEqual(numbers(newSectionRoundsOf(rounds)), [3]);
  const section = changeRepliesOf({ key: 'k', page, section: hero, rounds, selected: null });
  const component = changeComponentRepliesOf({ key: 'k', page, component: hero, rounds, selected: null });
  assert.match(chipsOf(section), /Abschnitt/u);
  assert.doesNotMatch(chipsOf(section), /Komponente|Danach/u);
  assert.match(chipsOf(component), /Komponente/u);
  assert.notEqual(section.key, component.key);

  const target = (kind, number) => ({ kind, targetId: hero.id, number });
  const before = [target('section', 1)];
  assert.deepEqual(answeredTargetOf(before, [...before, target('component', 1)]), target('component', 1));
});

for (const { name, section } of PICKS) {
  test(`${name}: a new-sections round takes page focus when a section round lands in the same update`, () => {
    const addition = { kind: 'new', targetId: 'new-sections', number: 1 };
    const versions = { kind: 'section', targetId: section, number: 1 };
    assert.deepEqual(answeredTargetOf([], [addition, versions]), addition);
  });
}

for (const { name, section, piece } of PICKS) {
  const scope = { key: name, pageId: 'start' };
  const page = { scope, step: 'startseite', rounds: [], renamesBefore: 0 };
  const previous = {
    source: page,
    value: {
      ...markForRounds(page),
      place: { ...scope, section, components: [{ id: piece, at: 0 }] },
      selection: { id: 'previous-frame', label: 'Vorher' },
    },
  };
  const versions = { kind: 'section', targetId: section, number: 1 };
  const addition = { kind: 'new', targetId: 'new-sections', number: 1 };
  const layout = { kind: 'page', targetId: scope.pageId, number: 1 };
  const component = { kind: 'component', targetId: piece, number: 1 };

  test(`${name}: a page round clears the mark through drawing, insertion and dismissal`, () => {
    for (const round of [addition, layout]) {
      const drawing = { ...page, rounds: [round] };
      const cleared = markForRounds(drawing, previous);
      assert.equal(cleared.place, null);
      assert.equal(cleared.selection, null);
      const drawn = { ...drawing, rounds: [{ ...round }] };
      assert.deepEqual(markForRounds(drawn, { source: drawing, value: cleared }), cleared);
      assert.deepEqual(markForRounds(drawn, { source: drawn, value: cleared }), cleared);
      const closed = markForRounds(page, { source: drawn, value: cleared });
      assert.equal(closed.place, null);

      const clicked = { ...cleared, place: previous.value.place };
      assert.deepEqual(markForRounds(drawn, { source: drawn, value: clicked }).place, clicked.place);
    }
  });

  test(`${name}: section versions name their section, a component round names its component and a direct edit keeps the mark`, () => {
    const sectionRound = markForRounds({ ...page, rounds: [versions] }, previous);
    assert.deepEqual(sectionRound.place, { ...scope, section });
    const changing = markForRounds(page, { source: { ...page, rounds: [versions] }, value: sectionRound });
    assert.deepEqual(changing.place, sectionRound.place);
    const componentRound = markForRounds({ ...page, rounds: [component] }, previous);
    assert.deepEqual(componentRound.place, { ...scope, id: piece, from: previous.value.place, renamesBefore: 0 });

    const foundation = { ...page, step: 'farben', rounds: [versions] };
    const away = markForRounds(foundation, previous);
    assert.deepEqual(away.place, previous.value.place);
    assert.equal(away.selection, null);
    assert.deepEqual(
      markForRounds({ ...foundation, step: 'startseite' }, { source: foundation, value: away }).place,
      away.place,
    );

    const direct = markForRounds(page, previous);
    assert.deepEqual(direct.place, previous.value.place);
    assert.deepEqual(markForRounds({ ...page, scope: { ...scope, pageId: 'andere-seite' } }, previous).place, null);
  });

  test(`${name}: a taken proposal and its undo keep the page marked, a mark set in between stays until the round is back`, () => {
    const open = { ...page, rounds: [addition] };
    const drawing = markForRounds(open, previous);
    const partly = markForRounds({ ...page, rounds: [{ ...addition }] }, { source: open, value: drawing });
    assert.equal(partly.place, null);
    const taken = markForRounds(page, { source: open, value: { ...partly, place: { ...scope, section } } });
    assert.deepEqual(taken.place, { ...scope, section });
    assert.equal(markForRounds(open, { source: page, value: taken }).place, null);
  });

  test(`${name}: another page and back marks the page, a section picked on the other page keeps its mark`, () => {
    const elsewhere = { ...page, scope: { ...scope, pageId: 'andere-seite' }, rounds: [versions] };
    const away = markForRounds(elsewhere, previous);
    assert.equal(away.place, null);
    assert.equal(markForRounds({ ...page, rounds: [addition] }, { source: elsewhere, value: away }).place, null);
    const picked = { ...elsewhere.scope, section };
    const jump = { source: page, value: { ...previous.value, place: picked, selection: null } };
    assert.deepEqual(markForRounds(elsewhere, jump).place, picked);
  });

  test(`${name}: a component round holds the earlier mark through a second round and a rename`, () => {
    const first = { ...page, rounds: [component] };
    const opened = markForRounds(first, previous);
    const again = { ...page, rounds: [component, { ...component, number: 2 }], renamesBefore: 1 };
    const second = markForRounds(again, { source: first, value: opened });
    assert.deepEqual(second.place, { ...scope, id: piece, from: previous.value.place, renamesBefore: 1 });
    const renamed = markForRounds({ ...again, renamesBefore: 2 }, { source: again, value: second });
    assert.deepEqual(renamed.place, second.place);
  });
}
