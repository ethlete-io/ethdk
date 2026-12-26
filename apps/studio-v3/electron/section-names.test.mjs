import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  changeRepliesOf,
  noteSendOf,
  replaceWishOf,
  sectionLabelOf,
  sectionRoundsOf,
} from '../src/app/explorer-tree.ts';
import { withShownContextOf } from './agent-session.mjs';

const teetime = JSON.parse(readFileSync(new URL('./fixtures/teetime-page.json', import.meta.url), 'utf8'));
const [, , first, second] = teetime.sections;
const named = (name) => ({
  ...teetime,
  sections: teetime.sections.map((section) => (section.id === first.id ? { ...section, name } : section)),
});

test('the agent message carries the section id beside the readable label', () => {
  assert.equal(
    withShownContextOf('weiter', 'Startseite › Vorteile 2', { section: second.id }),
    `Gezeigt in Studio: Startseite › Vorteile 2 (Abschnitt ${second.id}).\n\nweiter`,
  );
  assert.equal(
    withShownContextOf('weiter', 'Startseite „B“ aus Runde 1', { openRound: 'Runde 1 mit „A“, „B“' }),
    'Offen in Studio: Runde 1 mit „A“, „B“.\n\nGezeigt in Studio: Startseite „B“ aus Runde 1.\n\nweiter',
  );
  assert.equal(withShownContextOf('weiter', 'Startseite'), 'Gezeigt in Studio: Startseite.\n\nweiter');
  assert.equal(
    withShownContextOf('weiter', 'Startseite › Karte', { component: 'karte' }),
    'Gezeigt in Studio: Startseite › Karte (Komponente karte).\n\nweiter',
  );
});

test('a component marked in the page is named with its section', () => {
  assert.equal(
    withShownContextOf('weiter', 'Startseite › Liste › Karte', { section: 'liste', component: 'karte' }),
    'Gezeigt in Studio: Startseite › Liste › Karte (Komponente karte, Abschnitt liste).\n\nweiter',
  );
});

test('a marked element is told by its selector, after what Studio shows', () => {
  assert.equal(
    withShownContextOf('weiter', 'Startseite › Liste', { section: 'liste', element: '[data-section="liste"] > h2' }),
    'Gezeigt in Studio: Startseite › Liste (Abschnitt liste).\n\nMarkiertes Element: [data-section="liste"] > h2\n\nweiter',
  );
});

test('a note chip and a replace wish name the section they are about', () => {
  const round = {
    section: second.id,
    number: 1,
    note: '',
    replace: false,
    replies: [],
    alternatives: [{ id: 'a', name: 'Karten', recommended: true }],
  };
  const { notes } = changeRepliesOf({ key: 'k', page: teetime, section: second, rounds: [round], selected: null });

  assert.deepEqual(
    notes.map((chip) => chip.contextSection),
    [second.id, second.id],
  );
  assert.deepEqual(noteSendOf(notes[0], 'x'), { text: 'x', lead: 'Weiter an „Karten“:' });
  assert.equal(replaceWishOf({ page: teetime, section: second, wish: 'x' }).contextSection, second.id);
});

test('a round without a note is headed by the section name, not the catalog label', () => {
  const page = named('Erwartungen');
  const section = page.sections.find((entry) => entry.id === first.id);
  const round = { section: first.id, number: 1, note: '', replace: false, replies: [], alternatives: [] };

  assert.equal(sectionRoundsOf([round], { section, page })[0].title, 'Erwartungen');
});

test('a generated number skips a name an agent already gave another section', () => {
  const agentNamed = { ...first, id: 'agent-named', name: 'Vorteile 2' };
  const page = { ...teetime, sections: [...teetime.sections, agentNamed] };
  const labels = page.sections.map((section) => sectionLabelOf(page, section));

  assert.equal(new Set(labels).size, labels.length);
  assert.equal(labels[2], 'Vorteile');
  assert.equal(labels[3], 'Vorteile 3');
  assert.equal(labels[5], 'Vorteile 2');
});
