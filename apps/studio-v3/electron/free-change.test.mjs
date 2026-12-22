import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { sectionRoundsOf, sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitSectionRound, writeSplitSections } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-free-change-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const replaceRound = (number, rounds = 'free-turnier-replace-round') => sectionRoundFixture(`${rounds}-${number}`);

after(() => rmSync(project, { recursive: true, force: true }));

const splitFreePage = (name, page = 'free-page.json') => {
  const folder = join(project, name);
  writeSplitSections(folder, JSON.parse(readFileSync(fixture(page), 'utf8')).sections);
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));

  return folder;
};

const addSplitRound = (folder, number, rounds) => {
  writeSplitSectionRound(join(folder, 'pages', 'start', `turnier-round-${number}`), replaceRound(number, rounds));
  askAbout(folder, ['turnier']);
};

const usesOf = (state, partId) => {
  const sectionIds = (state.parts.find((part) => part.id === partId)?.usedBy ?? []).map((use) => use.sectionId);

  return state.page.sections
    .map((section) => [section.name, sectionIds.filter((id) => id === section.id).length])
    .filter(([, count]) => count);
};

test('a replace round on a free page carries three whole free section bodies', async () => {
  const folder = splitFreePage('round');
  addSplitRound(folder, 1);
  const state = await startStateOf(folder);

  assert.deepEqual(state.errors, []);
  const [round] = state.sectionRounds;
  assert.equal(round.replace, true);
  assert.deepEqual(
    round.alternatives.map((alternative) => [alternative.id, alternative.section.name, alternative.recommended]),
    [
      ['a', 'Live aus der Halle', true],
      ['b', 'Stadtliga-Tabelle', false],
      ['c', 'Pokale im Überblick', false],
    ],
  );
  const turnier = state.page.sections.find((section) => section.id === 'turnier');
  const [shown] = sectionRoundsOf(state.sectionRounds, { section: turnier, page: state.page });
  assert.deepEqual(
    shown.alternatives.map((entry) => entry.alternative.free.html),
    replaceRound(1).alternatives.map((alternative) =>
      alternative.section.html.replace(/^<section[^>]*>|<\/section>$/gu, ''),
    ),
  );
});

test('"Nichts davon", then adopting from the next round replaces the section in place and settles both rounds', async () => {
  const folder = splitFreePage('adopt');
  addSplitRound(folder, 1);
  addSplitRound(folder, 2);
  const before = await startStateOf(folder);
  assert.deepEqual(
    before.sectionRounds.map((round) => [round.section, round.number]),
    [
      ['turnier', 1],
      ['turnier', 2],
    ],
  );

  await adoptOption(folder, { step: 'startseite', section: 'turnier', round: 2, id: 'a' });
  const { section } = replaceRound(2).alternatives[0];
  const written = (await startStateOf(folder)).page.sections;
  assert.deepEqual(
    written.map((entry) => entry.id),
    ['kopf', 'spiele', 'turnier', 'pokale', 'news'],
  );
  assert.equal(written[2].name, section.name);
  assert.match(
    readFileSync(join(folder, 'elements', 'turnier', 'turnier.html'), 'utf8'),
    /<h2 class="m-0 text-\[2rem\]">Diese Woche<\/h2>/,
  );

  const after = await startStateOf(folder);
  assert.deepEqual(after.errors, []);
  assert.deepEqual(after.sectionRounds, []);
  assert.equal(after.page.sections[2].name, 'Spielplan der Woche');
});

test('the part records follow the adopted section', async () => {
  const folder = splitFreePage('adopt-records', 'free-page-studio-parts.json');
  addSplitRound(folder, 1, 'free-turnier-replace-studio-parts-round');
  addSplitRound(folder, 2, 'free-turnier-replace-studio-parts-round');
  await adoptOption(folder, { step: 'startseite', section: 'turnier', round: 2, id: 'a' });
  const after = await startStateOf(folder);

  assert.deepEqual(usesOf(after, 'match-card'), [
    ['Spiele heute', 4],
    ['Spielplan der Woche', 3],
    ['Wettbewerbe', 3],
  ]);
  assert.deepEqual(usesOf(after, 'card'), [['Wettbewerbe', 2]]);
  assert.deepEqual(usesOf(after, 'primary-button'), [['Spielplan der Woche', 1]]);
});

test('moving a free section reorders the page, the first and last cannot go further', async () => {
  const folder = splitFreePage('move');
  const before = await startStateOf(folder);
  assert.deepEqual(sectionToolsOf(before.page, 'kopf'), { up: false, down: true, drop: true });
  assert.deepEqual(sectionToolsOf(before.page, 'news'), { up: true, down: false, drop: true });

  await moveSection(folder, 'news', -1);
  const moved = await startStateOf(folder);
  assert.deepEqual(
    moved.page.sections.map((section) => section.name),
    ['Schwebender Kopf', 'Spiele heute', 'Nächstes Turnier', 'News', 'Wettbewerbe'],
  );
  assert.deepEqual(sectionToolsOf(moved.page, 'pokale'), { up: true, down: false, drop: true });
  await assert.rejects(moveSection(folder, 'pokale', 1), /kann nicht weiter/);
});

test('dropping a free section takes its part uses with it', async () => {
  const folder = splitFreePage('drop', 'free-page-studio-parts.json');
  await dropSection(folder, 'pokale');
  const dropped = await startStateOf(folder);

  assert.deepEqual(
    dropped.page.sections.map((section) => section.id),
    ['kopf', 'spiele', 'turnier', 'news'],
  );
  assert.deepEqual(usesOf(dropped, 'match-card'), [['Spiele heute', 4]]);
  assert.deepEqual(usesOf(dropped, 'card'), [['Nächstes Turnier', 1]]);
  assert.deepEqual(usesOf(dropped, 'secondary-button'), []);
});
