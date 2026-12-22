import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { addComment, messageWithCommentsOf, readComments, sendDrafts, targetOf } from './comments.mjs';
import { freePageOf } from './page.mjs';
import { partRoundOf, usedByOf } from './parts.mjs';
import { adoptOption, dropSection, setPartReason } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitPartsPage } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-parts-'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name) => {
  const folder = join(project, name);
  writeSplitPartsPage(folder);

  return folder;
};

const writePartRound = (folder, partId, number, alternatives) => {
  mkdirSync(join(folder, 'parts', partId), { recursive: true });
  writeFileSync(
    join(folder, 'parts', partId, `round-${number}.json`),
    JSON.stringify({ note: 'n', replies: ['Weiter an A'], alternatives }),
  );
};

/** Writes the checked-in section round `name` as a split page takes it: each alternative's markup and css beside its json. */
const writeSplitSectionRound = (name, to) => {
  mkdirSync(to, { recursive: true });
  for (const { id, section, ...alternative } of sectionRoundFixture(name).alternatives) {
    const [, className, inner] = /^<section class="([\w-]+)">(.*)<\/section>$/su.exec(section.html);
    writeFileSync(join(to, `${id}.html`), inner);
    writeFileSync(join(to, `${id}.css`), section.css.replace(`.${className} `, ':host '));
    writeFileSync(join(to, `${id}.json`), JSON.stringify(alternative));
  }
};

const alternatives = [
  { id: 'a', name: 'Weich', why: 'ruhiger', recommended: true, appearance: { variant: 'tonal', size: 'lg' } },
  { id: 'b', name: 'Klar', why: 'klarer', appearance: { variant: 'outline', size: 'md' } },
];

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

test('a free section inside a repeat counts its part once per row under the outer section', () => {
  const free = freePageOf({
    html: `<studio-repeat set="titles"><section data-section="list">
      <div data-section="nested"><studio-part ref="primary-button"><studio-field name="title"></studio-field></studio-part></div>
    </section></studio-repeat>`,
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
  writeSplitSectionRound('c2-replace-round', join(start, 'sorten-round-1'));
  askAbout(folder, ['sorten']);
  await adoptOption(folder, { step: 'startseite', section: 'sorten', round: 1, id: 'b' });

  const card = (await startStateOf(folder)).parts.find((record) => record.id === 'card');
  assert.deepEqual(sectionsOf(card), ['vorteile', 'newsletter']);
});

test('a part round is read, adopting it changes the record for every section and settles the round', async () => {
  const folder = productWith('adopt');
  writePartRound(folder, 'primary-button', 1, alternatives);
  const before = await startStateOf(folder);
  assert.deepEqual(before.errors, []);
  assert.equal(before.partRounds.length, 1);
  assert.equal(before.partRounds[0].partId, 'primary-button');

  await adoptOption(folder, { step: 'startseite', partId: 'primary-button', round: 1, id: 'a' });

  const after = await startStateOf(folder);
  const primary = after.parts.find((record) => record.id === 'primary-button');
  assert.deepEqual(primary.appearance, { variant: 'tonal', size: 'lg' });
  assert.equal(primary.inherited, false);
  assert.equal(primary.usedBy.length, 2);
  assert.deepEqual(after.partRounds, []);
  assert.equal(JSON.parse(readFileSync(join(folder, 'parts.json'), 'utf8')).settledAt['primary-button'], 1);
  assert.deepEqual(after.settled, [{ kind: 'part', targetId: 'primary-button', number: 1 }]);
});

test('a pin on a part retires once its round is adopted, and so does a pin on a section', async () => {
  const folder = productWith('retire');
  writePartRound(folder, 'primary-button', 1, alternatives);
  writeSplitSectionRound('c2-change-round', join(folder, 'pages', 'start', 'hero-round-1'));
  askAbout(folder, ['hero']);
  const pins = [
    { step: 'startseite', sentAt: 'x', afterRound: 0, partId: 'primary-button' },
    { step: 'startseite', sentAt: 'x', afterRound: 0, sectionId: 'hero' },
  ];
  const open = async () => {
    const state = await startStateOf(folder);
    const rounds = [
      ...state.sectionRounds.map((round) => ({ kind: 'section', targetId: round.section, number: round.number })),
      ...state.partRounds.map((round) => ({ kind: 'part', targetId: round.partId, number: round.number })),
      ...state.settled,
    ];

    return openPinsOf(pins, { step: 'startseite', rounds }).length;
  };
  assert.equal(await open(), 0);

  await adoptOption(folder, { step: 'startseite', partId: 'primary-button', round: 1, id: 'a' });
  await adoptOption(folder, { step: 'startseite', section: 'hero', round: 1, id: 'a' });

  assert.equal(await open(), 0);
  assert.equal(openPinsOf(pins, { step: 'startseite', rounds: [] }).length, 2);
});

test('a part round with an appearance the SDK does not have is an error, not a round', async () => {
  const folder = productWith('bad');
  writePartRound(folder, 'primary-button', 1, [
    alternatives[0],
    { ...alternatives[1], appearance: { variant: 'neon', size: 'md' } },
  ]);

  const state = await startStateOf(folder);
  assert.deepEqual(state.partRounds, []);
  assert.match(state.errors[0], /parts\/primary-button\/round-1\.json ist ungültig: .*"variant" "neon"/);
});

test('a round needs two to four alternatives with exactly one recommended', () => {
  const record = { id: 'card', kind: 'card' };
  const one = JSON.stringify({ replies: ['x'], alternatives: [alternatives[0]] });
  assert.throws(() => partRoundOf(one, { partId: 'card', number: 1, record }), /zwei bis vier/);
  const none = JSON.stringify({
    replies: ['x'],
    alternatives: ['a', 'b'].map((id) => ({
      id,
      name: id,
      why: 'x',
      appearance: { variant: 'filled' },
    })),
  });
  assert.throws(() => partRoundOf(none, { partId: 'card', number: 1, record }), /recommended/);
});

test('the reason for overriding an inherited part is stored on its record', async () => {
  const folder = productWith('reason');
  await setPartReason(folder, { partId: 'header-button', reason: 'Zu klein auf dem Handy' });

  const header = (await startStateOf(folder)).parts.find((record) => record.id === 'header-button');
  assert.equal(header.reason, 'Zu klein auf dem Handy');
  assert.equal(header.inherited, false);
  assert.deepEqual(header.appearance, { variant: 'filled', size: 'sm' });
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
  assert.deepEqual(targetOf(comments[0]), { kind: 'part', id: 'primary-button' });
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
  assert.deepEqual(seen, [['startseite', { kind: 'part', id: 'primary-button' }]]);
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
