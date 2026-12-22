import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changePartRepliesOf,
  changeRepliesOf,
  markedPartOf,
  noteMessageOf,
  partNameOf,
  partRoundsOf,
} from '../src/app/explorer-tree.ts';
import { openPinsOf, pageLayoutOf, pinPlaceOf, pinsOnCanvasOf, roundIdsOf } from '../src/app/canvas-layout.ts';
import { freePageOf } from './page.mjs';
import { partRecordsOf, partRoundOf } from './parts.mjs';

const part = (ref, text = 'x') => `<studio-part ref="${ref}">${text}</studio-part>`;
const body = (id, name, html) => ({ id, name, purpose: name, html, css: '', why: '' });
const page = {
  free: { html: '', css: '' },
  split: true,
  component: { file: 'pages/start/page.component.ts', unknownElements: [] },
  replies: ['Ruhiger'],
  sections: [
    body('hero', 'Bühne', `<section>${part('primary-button', 'Los')}${part('secondary-button', 'Mehr')}</section>`),
    body('faq', 'Fragen', '<section><h2>Fragen</h2></section>'),
    body('newsletter', 'Newsletter', `<section>${part('primary-button', 'Abo')}</section>`),
  ],
};
const stored = {
  parts: {
    'primary-button': { name: 'Hauptbutton', kind: 'button', appearance: { variant: 'filled', size: 'md' } },
    'secondary-button': { name: 'Zweitbutton', kind: 'button', appearance: { variant: 'outline', size: 'md' } },
    card: { kind: 'card', appearance: { variant: 'outlined' } },
  },
  settledAt: {},
};

const written = freePageOf({
  html: page.sections.map(({ id, html }) => `<section data-section="${id}">${html}</section>`).join(''),
});
const parts = partRecordsOf(stored, written);
const primary = parts.find((part) => part.id === 'primary-button');

const roundText = JSON.stringify({
  replies: ['Ruhiger'],
  alternatives: [
    { id: 'a', name: 'Zart', why: 'ruhig', recommended: true, appearance: { variant: 'tonal', size: 'md' } },
    { id: 'b', name: 'Groß', why: 'laut', recommended: false, appearance: { variant: 'outline', size: 'xl' } },
  ],
});
const partRound = partRoundOf(roundText, { partId: 'primary-button', number: 1, record: primary });

const optionOf = (extra) => ({
  id: 'a',
  name: 'x',
  recommended: false,
  direction: null,
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
  ...extra,
});

test('a part round and a section round with the same number and option never share an id', () => {
  const part = roundIdsOf({ kind: 'part', targetId: 'primary-button', number: 1 }, 'a');
  const section = roundIdsOf({ kind: 'section', targetId: 'hero', number: 1 }, 'a');

  assert.equal(part.idBase, 'part:primary-button:r1:a');
  assert.equal(section.idBase, 'section:hero:r1:a');
  assert.notEqual(part.selectId, section.selectId);
  assert.equal(roundIdsOf({ number: 2 }, 'c').idBase, 'r2:c');
});

test('a part round draws every alternative on the split page, cropped to the first section that uses the part', () => {
  const [round] = partRoundsOf([partRound], { record: primary, parts, page });
  for (const alternative of round.alternatives) assert.deepEqual(alternative.page, { ...page, crop: 'hero' });
  const overridden = round.alternatives[1].parts.find((part) => part.id === 'primary-button');
  assert.equal(overridden.appearance.size, 'xl');
  assert.equal(parts.find((part) => part.id === 'primary-button').appearance.size, 'md');

  const { alternatives, ...head } = round;
  const layout = pageLayoutOf({
    option: optionOf({ id: 'page', page }),
    rounds: [
      {
        ...head,
        options: alternatives.map((alt) => optionOf({ id: alt.alternative.id, page: alt.page, parts: alt.parts })),
      },
    ],
  });
  const shown = layout.frames.filter((frame) => frame.kind === 'part' && frame.device === 'desktop');

  assert.deepEqual(
    shown.map((frame) => frame.id),
    ['part:primary-button:r1:a:desktop', 'part:primary-button:r1:b:desktop'],
  );
  assert.equal(shown[0].page.component, page.component);
  assert.equal(shown[1].parts.find((part) => part.id === 'primary-button').appearance.variant, 'outline');
  assert.equal(layout.rows.at(-1).kind, 'part');
});

test('a part round prefers a section both devices show, and a page that is not split shows whole', () => {
  const cropOn = (shownPage) =>
    partRoundsOf([partRound], { record: primary, parts, page: shownPage })[0].alternatives[0].page;
  const onlyOn = (ids) => ({
    ...page,
    sections: page.sections.map((section) => (ids.includes(section.id) ? { ...section, only: 'phone' } : section)),
  });

  assert.equal(cropOn(onlyOn(['hero'])).crop, 'newsletter');
  assert.equal(cropOn(onlyOn(['hero', 'newsletter'])).crop, 'hero');
  const whole = { ...page, split: false };
  assert.equal(cropOn(whole), whole);
});

test('a pin matches the frame of its own target, not a same-numbered round of another one', () => {
  const sectionRound = {
    kind: 'section',
    targetId: 'hero',
    number: 1,
    note: '',
    title: 'Bühne',
    plural: 'x',
    replies: [],
  };
  const [round] = partRoundsOf([partRound], { record: primary, parts, page });
  const make = (head, id) => ({ ...head, options: [optionOf({ id, page })] });
  const { alternatives, ...head } = round;
  void alternatives;
  const layout = pageLayoutOf({
    option: optionOf({ id: 'page', page }),
    rounds: [make(sectionRound, 'a'), make(head, 'a')],
    expanded: new Set([1]),
  });
  const base = { id: 'p', step: 'startseite', round: 1, option: 'a', x: 10, y: 10, text: 't', sentAt: null };
  const [onPart] = pinsOnCanvasOf(layout, { pins: [{ ...base, partId: 'primary-button' }] });
  const [onSection] = pinsOnCanvasOf(layout, { pins: [{ ...base, sectionId: 'hero' }] });
  const partFrame = layout.frames.find((frame) => frame.id === 'part:primary-button:r1:a:desktop');
  const sectionFrame = layout.frames.find((frame) => frame.id === 'section:hero:r1:a:desktop');

  assert.equal(onPart.y, partFrame.y + 10);
  assert.equal(onSection.y, sectionFrame.y + 10);
  assert.notEqual(partFrame.y, sectionFrame.y);
});

test('a pin placed on a round frame names that round target', () => {
  assert.deepEqual(
    pinPlaceOf({ frame: { w: 1280, round: 1, kind: 'part', targetId: 'card' }, partId: null, sectionId: 'products' }),
    { partId: 'card', sectionId: 'products', width: 1280 },
  );
  assert.deepEqual(
    pinPlaceOf({
      frame: { w: 1280, round: 1, kind: 'section', targetId: 'hero' },
      partId: 'primary-button',
      sectionId: 'hero',
    }),
    { sectionId: 'hero', width: 1280 },
  );
});

test('a sent pin retires only with a later round of its own target', () => {
  const sent = { step: 'startseite', sentAt: 'x', afterRound: 1, partId: 'primary-button' };
  const rounds = [
    { kind: 'section', targetId: 'hero', number: 2 },
    { kind: 'part', targetId: 'primary-button', number: 1 },
  ];

  assert.deepEqual(openPinsOf([sent], { step: 'startseite', rounds }), [sent]);
  assert.deepEqual(
    openPinsOf([sent], {
      step: 'startseite',
      rounds: [...rounds, { kind: 'part', targetId: 'primary-button', number: 2 }],
    }),
    [],
  );
});

test('part replies reuse the section chips and "Nichts davon" needs a note', () => {
  const replies = changePartRepliesOf({
    key: 'k',
    page,
    partId: 'primary-button',
    parts,
    rounds: [partRound],
    selected: null,
  });

  assert.deepEqual(
    replies.notes.map((note) => note.chip),
    ['Weiter an „Zart“', 'Nichts davon'],
  );
  assert.equal(replies.notes[0].context, 'Hauptbutton „Zart“ aus Runde 1');
  assert.equal(noteMessageOf(replies.notes[1], ''), null);
  assert.equal(noteMessageOf(replies.notes[1], ' Zu laut '), 'Nichts davon: Zu laut');
  assert.deepEqual(
    changePartRepliesOf({ key: 'k', page, partId: 'card', rounds: [partRound], selected: null }).notes,
    [],
  );
  assert.deepEqual(
    changeRepliesOf({ key: 'k', page, section: page.sections[0], rounds: [], selected: null }).notes,
    [],
  );
});

test('the marked part is the part of the last round, none without rounds', () => {
  assert.equal(markedPartOf([partRound]), 'primary-button');
  assert.equal(markedPartOf([]), null);
});

test('a part is named from its record, else from its kind, never by its id', () => {
  const header = { kind: 'button', usedBy: [{ sectionId: 'header' }] };
  const named = {
    ...Object.fromEntries(parts.map((part) => [part.id, partNameOf(part)])),
    'header-button': partNameOf(header),
  };

  assert.deepEqual(named, {
    'primary-button': 'Hauptbutton',
    'secondary-button': 'Zweitbutton',
    'header-button': 'Button',
    card: 'Karte',
  });
  assert.equal(partNameOf(undefined), 'Bauteil');
  const [round] = partRoundsOf([partRound], { record: { ...primary }, parts, page });
  assert.equal(round.title, 'Hauptbutton');
  assert.ok(
    !changePartRepliesOf({ key: 'k', page, partId: 'primary-button', parts, rounds: [], selected: null }).key.includes(
      'Hauptbutton',
    ),
  );
});
