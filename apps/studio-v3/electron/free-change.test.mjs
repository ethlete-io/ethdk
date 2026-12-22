import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boardOf, sectionRoundsOf, sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound, sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitSectionRound, writeSplitSections } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-free-change-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const replaceRound = (number) => sectionRoundFixture(`free-turnier-replace-round-${number}`);

after(() => rmSync(project, { recursive: true, force: true }));

const finishedFreePage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('free-page.json'), join(folder, 'pages', 'start', 'page.json'));
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));

  return folder;
};

const addRound = (folder, number) => {
  copySectionRound(`free-turnier-replace-round-${number}`, join(folder, 'pages', 'start', `turnier-round-${number}`));
  askAbout(folder, ['turnier']);
};

const splitFreePage = (name) => {
  const folder = join(project, name);
  writeSplitSections(folder, JSON.parse(readFileSync(fixture('free-page.json'), 'utf8')).sections);
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));

  return folder;
};

const addSplitRound = (folder, number) => {
  writeSplitSectionRound(join(folder, 'pages', 'start', `turnier-round-${number}`), replaceRound(number));
  askAbout(folder, ['turnier']);
};

const writtenPage = (folder) => JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'));
const usesOf = (state, partId) =>
  boardOf({ parts: state.parts, partRounds: [], page: state.page, base: 'sdk' })
    .find((entry) => entry.id === partId)
    ?.pages[0].sections.map((use) => [use.section, use.count]) ?? [];

test('a replace round on a free page carries three whole free section bodies', async () => {
  const folder = finishedFreePage('round');
  addRound(folder, 1);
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
    shown.alternatives.map((alternative) => alternative.section.html),
    replaceRound(1).alternatives.map((alternative) => alternative.section.html),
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
  assert.match(readFileSync(join(folder, 'elements', 'turnier', 'turnier.html'), 'utf8'), /class="week-title"/);

  const after = await startStateOf(folder);
  assert.deepEqual(after.errors, []);
  assert.deepEqual(after.sectionRounds, []);
  assert.equal(after.page.sections[2].name, 'Spielplan der Woche');
  assert.deepEqual(usesOf(after, 'match-card'), [
    ['Spiele heute', 4],
    ['Spielplan der Woche', 3],
    ['Wettbewerbe', 3],
  ]);
  assert.deepEqual(usesOf(after, 'card'), [['Wettbewerbe', 2]]);
  assert.deepEqual(usesOf(after, 'primary-button'), [['Spielplan der Woche', 1]]);
});

test('moving a free section reorders the page, the first and last cannot go further', async () => {
  const folder = finishedFreePage('move');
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
  const folder = splitFreePage('drop');
  await dropSection(folder, 'pokale');
  const dropped = await startStateOf(folder);

  assert.deepEqual(
    dropped.page.sections.map((section) => section.id),
    ['kopf', 'spiele', 'turnier', 'news'],
  );
  assert.deepEqual(usesOf(dropped, 'match-card'), [['Spiele heute', 4]]);
  assert.deepEqual(usesOf(dropped, 'card'), [['Nächstes Turnier', 1]]);
  assert.deepEqual(usesOf(dropped, 'secondary-button'), []);
  assert.equal(
    boardOf({ parts: dropped.parts, partRounds: [], page: dropped.page, base: 'sdk' }).some(
      (entry) => entry.id === 'secondary-button',
    ),
    false,
  );
});
