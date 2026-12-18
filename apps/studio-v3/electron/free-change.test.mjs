import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boardOf, sectionRoundsOf, sectionToolsOf } from '../src/app/explorer-tree.ts';
import { adoptOption, dropSection, moveSection, startStateOf } from './studio-ipc.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-free-change-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const replaceRound = (number) => JSON.parse(readFileSync(fixture(`free-turnier-replace-round-${number}.json`), 'utf8'));

after(() => rmSync(project, { recursive: true, force: true }));

const finishedFreePage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('free-page.json'), join(folder, 'pages', 'start', 'page.json'));
  cpSync(fixture('free-data'), join(folder, 'data'), { recursive: true });
  copyFileSync(fixture('free-parts.json'), join(folder, 'parts.json'));
  writeFileSync(
    join(folder, 'pages', 'start', 'walk.json'),
    JSON.stringify({ kopf: 'kept', spiele: 'kept', turnier: 'kept', pokale: 'kept', news: 'kept' }),
  );

  return folder;
};

const addRound = (folder, number) =>
  copyFileSync(
    fixture(`free-turnier-replace-round-${number}.json`),
    join(folder, 'pages', 'start', `turnier-round-${number}.json`),
  );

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
  const folder = finishedFreePage('adopt');
  addRound(folder, 1);
  addRound(folder, 2);
  const before = await startStateOf(folder);
  assert.deepEqual(
    before.sectionRounds.map((round) => [round.section, round.number]),
    [
      ['turnier', 1],
      ['turnier', 2],
    ],
  );

  await adoptOption(folder, { step: 'startseite', section: 'turnier', round: 2, id: 'a' });
  const { section, why } = replaceRound(2).alternatives[0];
  const written = writtenPage(folder).sections;
  assert.deepEqual(
    written.map((entry) => entry.id),
    ['kopf', 'spiele', 'turnier', 'pokale', 'news'],
  );
  assert.deepEqual(written[2], { id: 'turnier', ...section, why });

  const after = await startStateOf(folder);
  assert.deepEqual(after.errors, []);
  assert.deepEqual(after.sectionRounds, []);
  assert.equal(after.page.sections[2].name, 'Spielplan der Woche');
  assert.deepEqual(after.walk, {
    done: { kopf: 'kept', spiele: 'kept', turnier: 'kept', pokale: 'kept', news: 'kept' },
    current: null,
  });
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
  const folder = finishedFreePage('drop');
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
