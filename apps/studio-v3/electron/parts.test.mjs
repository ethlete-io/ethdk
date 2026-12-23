import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { addComment, messageWithCommentsOf, readComments, sendDrafts, targetOf } from './comments.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitStartPage, writeSplitSectionRound } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-parts-'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name) => {
  const folder = join(project, name);
  writeSplitStartPage(folder);

  return folder;
};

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
