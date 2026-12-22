import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  changeRepliesOf,
  noteMessageOf,
  partRoundsOf,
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
  assert.equal(withShownContextOf('weiter', 'Startseite'), 'Gezeigt in Studio: Startseite.\n\nweiter');
  assert.equal(
    withShownContextOf('weiter', 'Startseite › Karte', { component: 'karte' }),
    'Gezeigt in Studio: Startseite › Karte (Komponente karte).\n\nweiter',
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
  assert.equal(noteMessageOf(notes[0], 'x'), 'Weiter an „Karten“: x');
  assert.equal(replaceWishOf({ page: teetime, section: second, wish: 'x' }).contextSection, second.id);
});

test('a round without a note is headed by the section name, not the catalog label', () => {
  const page = named('Erwartungen');
  const section = page.sections.find((entry) => entry.id === first.id);
  const round = { section: first.id, number: 1, note: '', replace: false, replies: [], alternatives: [] };

  assert.equal(sectionRoundsOf([round], { section, page })[0].title, 'Erwartungen');
});

test('a part round preview keeps the section numbers of the live page', () => {
  const record = { id: 'card', kind: 'card', usedBy: [{ sectionId: second.id }] };
  const alternative = { id: 'a', name: 'x', why: '', recommended: true, appearance: { variant: 'outlined' } };
  const round = { partId: 'card', number: 1, note: '', replies: [], alternatives: [alternative] };
  const [shown] = partRoundsOf([round], { record, parts: [record], page: { ...teetime, split: true } });
  const { crop, sections } = shown.alternatives[0].page;
  const preview = sections.find((section) => section.id === crop);

  assert.equal(preview.id, second.id);
  assert.equal(sectionLabelOf(shown.alternatives[0].page, preview), sectionLabelOf(teetime, second));
  assert.notEqual(sectionLabelOf(teetime, second), sectionLabelOf(teetime, first));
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
