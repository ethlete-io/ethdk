import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  changeRepliesOf,
  framePickOf,
  isChangeMode,
  markedSectionOf,
  noteMessageOf,
  replaceContextOf,
  replaceWishOf,
  sectionContextOf,
  sectionEventOf,
  sectionRoundsOf,
  sectionToolsOf,
} from '../src/app/explorer-tree.ts';
import { rectHolds, roundHeadingOf } from '../src/app/canvas-layout.ts';
import { pageOf, sectionRoundOf } from './page.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const page = pageOf(fixture('page.json'));
const headerRound = sectionRoundOf(fixture('header-round-1.json'), { section: 'header', number: 1, page });
const header = page.sections[0];
const hero = page.sections[1];
const footer = page.sections.at(-1);
const done = Object.fromEntries(page.sections.map((section) => [section.id, 'kept']));
const changeWalk = { done, current: null };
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

test('change mode starts when the walk has no current section', () => {
  assert.equal(isChangeMode(changeWalk), true);
  assert.equal(isChangeMode({ done: {}, current: 'header' }), false);
  assert.equal(isChangeMode(null), false);
});

test('in change mode the marked section is the picked one, any section, or none', () => {
  assert.equal(markedSectionOf({ walk: changeWalk, page, picked: 'sorten' }), 'sorten');
  assert.equal(markedSectionOf({ walk: changeWalk, page, picked: null }), null);
  assert.equal(markedSectionOf({ walk: changeWalk, page, picked: 'dropped' }), null);
  assert.equal(markedSectionOf({ walk: { done: {}, current: 'header' }, page, picked: 'hero' }), 'header');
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
  assert.deepEqual(sectionToolsOf({ ...page, sections: [header] }, header.id), { up: false, down: false, drop: false });
  assert.equal(sectionToolsOf(page, 'dropped'), null);
});

test('move, drop and replace send the texts of the spec', () => {
  assert.equal(sectionEventOf({ page, section: hero, action: 'up' }), 'Bühne nach oben verschoben.');
  assert.equal(sectionEventOf({ page, section: hero, action: 'down' }), 'Bühne nach unten verschoben.');
  assert.equal(sectionEventOf({ page, section: hero, action: 'drop' }), 'Bühne weggelassen.');
  assert.deepEqual(replaceWishOf({ page, section: hero, wish: 'ein Aufruf zum Shop' }), {
    text: 'Bühne: Durch etwas anderes ersetzen. Stattdessen: ein Aufruf zum Shop',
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

test('without a round of the section the chips are the page replies', () => {
  const replies = changeRepliesOf({ key: 'k', page, section: hero, rounds: [headerRound], selected: null });

  assert.deepEqual(replies.notes, []);
  assert.deepEqual(replies.texts, ['Kürzer', 'Ruhiger', 'Mehr Produkte']);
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

  assert.equal(noteMessageOf(further, ' Mehr Luft '), 'Weiter an „Mittig und ruhig“: Mehr Luft');
  assert.equal(noteMessageOf(further, ''), null);
  assert.equal(noteMessageOf(none, 'Zu laut'), 'Nichts davon: Zu laut');
  assert.equal(noteMessageOf(none, ''), null);
  assert.equal(noteMessageOf(instead, 'Ein Video'), 'Stattdessen: Ein Video');
});

test('two sections of one name are told apart by a number, never an id, in context, events and replace request', () => {
  const twin = { ...page.sections.find((section) => section.id === 'fragen'), id: 'fragen-2' };
  const twinPage = { ...page, sections: [...page.sections, twin] };
  const first = twinPage.sections.find((section) => section.id === 'fragen');

  assert.equal(sectionContextOf(twinPage, first), 'Startseite › Fragen');
  assert.equal(sectionContextOf(twinPage, twin), 'Startseite › Fragen 2');
  assert.equal(sectionEventOf({ page: twinPage, section: twin, action: 'drop' }), 'Fragen 2 weggelassen.');
  assert.equal(
    replaceWishOf({ page: twinPage, section: twin, wish: 'x' }).text,
    'Fragen 2: Durch etwas anderes ersetzen. Stattdessen: x',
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
