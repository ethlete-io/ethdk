import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { addComment, messageWithCommentsOf, readComments, sendDrafts, targetOf } from './comments.mjs';
import { freePageOf } from './page.mjs';
import { usedByOf } from './parts.mjs';
import { adoptOption, dropSection } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitPartsPage, writeSplitSectionRound } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-parts-'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name) => {
  const folder = join(project, name);
  writeSplitPartsPage(folder, 'page-studio-parts.json');

  return folder;
};

const sectionsOf = (record) => [...new Set(record.usedBy.map((use) => use.sectionId))];

test('usedBy comes from the live sections: the shared primary button sits in hero and newsletter', async () => {
  const records = (await startStateOf(productWith('uses'))).parts;
  const primary = records.find((record) => record.id === 'primary-button');

  assert.deepEqual(primary.usedBy, [{ sectionId: 'hero' }, { sectionId: 'newsletter' }]);
  assert.deepEqual(primary.appearance, { variant: 'filled', size: 'md' });
  assert.equal(primary.inherited, true);
  assert.deepEqual(primary.planned, []);
  assert.deepEqual(sectionsOf(records.find((record) => record.id === 'card')), ['vorteile', 'sorten', 'newsletter']);
});

test('a free section inside a loop counts its part once per row under the outer section', () => {
  const free = freePageOf({
    html: `@for (one of titles(); track one.title) {<section data-section="list">
      <div data-section="nested"><studio-part ref="primary-button">{{ one.title }}</studio-part></div>
    </section>}`,
  });
  const data = { titles: [{ title: 'Eins' }, { title: 'Zwei' }, { title: 'Drei' }] };

  assert.deepEqual(usedByOf(free, 'primary-button', data), [
    { sectionId: 'list' },
    { sectionId: 'list' },
    { sectionId: 'list' },
  ]);
  assert.deepEqual(usedByOf(free, 'primary-button', { titles: [] }), []);
});

test('a dropped section leaves usedBy by itself', async () => {
  const folder = productWith('drop');
  await dropSection(folder, 'newsletter');

  const primary = (await startStateOf(folder)).parts.find((record) => record.id === 'primary-button');
  assert.deepEqual(
    primary.usedBy.map((use) => use.sectionId),
    ['hero'],
  );
});

test('a replaced section (C2 replace adoption) follows its new body in usedBy', async () => {
  const folder = productWith('replace');
  const start = join(folder, 'pages', 'start');
  writeSplitSectionRound(join(start, 'sorten-round-1'), sectionRoundFixture('c2-replace-round-studio-parts'));
  askAbout(folder, ['sorten']);
  await adoptOption(folder, { step: 'startseite', section: 'sorten', round: 1, id: 'b' });

  const card = (await startStateOf(folder)).parts.find((record) => record.id === 'card');
  assert.deepEqual(sectionsOf(card), ['vorteile', 'newsletter']);
});

test('a pin on a section retires once its round is adopted', async () => {
  const folder = productWith('retire');
  writeSplitSectionRound(join(folder, 'pages', 'start', 'hero-round-1'), sectionRoundFixture('c2-change-round'));
  askAbout(folder, ['hero']);
  const pins = [{ step: 'startseite', sentAt: 'x', afterRound: 0, sectionId: 'hero' }];
  const open = async () => {
    const state = await startStateOf(folder);
    const rounds = [
      ...state.sectionRounds.map((round) => ({ kind: 'section', targetId: round.section, number: round.number })),
      ...state.settled,
    ];

    return openPinsOf(pins, { step: 'startseite', rounds }).length;
  };
  assert.equal(await open(), 0);

  await adoptOption(folder, { step: 'startseite', section: 'hero', round: 1, id: 'a' });

  assert.equal(await open(), 0);
  assert.equal(openPinsOf(pins, { step: 'startseite', rounds: [] }).length, 1);
});

test('a pin carries part, section and width through the file and the message; newest round counts per target', async () => {
  const folder = productWith('pin');
  const pin = await addComment(
    folder,
    {
      step: 'startseite',
      round: null,
      option: 'aktuell',
      optionName: 'Aktuell',
      x: 10,
      y: 20,
      text: 'Button zu klein',
      partId: 'primary-button',
      sectionId: 'hero',
      width: 390,
    },
    new Date('2026-12-17T10:00:00Z'),
  );
  assert.equal(pin.partId, 'primary-button');

  const { comments } = await readComments(folder);
  assert.deepEqual([comments[0].partId, comments[0].sectionId, comments[0].width], ['primary-button', 'hero', 390]);
  assert.deepEqual(targetOf(comments[0]), { kind: 'section', id: 'hero' });
  assert.deepEqual(targetOf({ step: 'startseite', sectionId: 'hero' }), { kind: 'section', id: 'hero' });
  assert.deepEqual(targetOf({ step: 'farben' }), { kind: 'step', id: 'farben' });
  assert.match(
    messageWithCommentsOf('', comments),
    /Teil primary-button, Abschnitt hero, Breite 390, Punkt x 10 \/ y 20: Button zu klein/,
  );

  const seen = [];
  const [sent] = await sendDrafts(folder, [pin.id], {
    newestRoundOf: (step, target) => {
      seen.push([step, target]);

      return 4;
    },
  });
  assert.deepEqual(seen, [
    ['startseite', { kind: 'section', id: 'hero' }],
    ['startseite', { kind: 'step', id: 'startseite' }],
  ]);
  assert.equal(sent.afterRound, 4);
  assert.equal(sent.partId, 'primary-button');
});

test('a width outside desktop and phone is dropped', async () => {
  const folder = productWith('width');
  const pin = await addComment(folder, {
    step: 'startseite',
    round: null,
    option: 'aktuell',
    optionName: 'Aktuell',
    x: 1,
    y: 1,
    text: 'x',
    width: 700,
  });

  assert.equal('width' in pin, false);
});
