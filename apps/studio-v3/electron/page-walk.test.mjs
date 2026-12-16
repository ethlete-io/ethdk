import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { explorerOf, walkRepliesOf } from '../src/app/explorer-tree.ts';
import { pageOf, sectionRoundFileOf, sectionRoundOf } from './page.mjs';
import { adoptOption, keepSection, startStateOf } from './studio-ipc.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-walk-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));
const round = JSON.parse(readFileSync(fixture('header-round-1.json'), 'utf8'));
const roundWith = (change) => JSON.stringify({ ...round, ...change });

after(() => rmSync(project, { recursive: true, force: true }));

const productWithPage = (name) => {
  const folder = join(project, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  copyFileSync(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copyFileSync(fixture('header-round-1.json'), join(folder, 'pages', 'start', 'header-round-1.json'));

  return folder;
};

const sectionStatesOf = (state) =>
  explorerOf('startseite', state)[2].nodes[0].sections.map((section) => [section.id, section.state]);

test('a section round file name names its section and number', () => {
  assert.deepEqual(sectionRoundFileOf('vorteile-round-2.json'), { section: 'vorteile', number: 2 });
  assert.equal(sectionRoundFileOf('page.json'), null);
  assert.equal(sectionRoundFileOf('walk.json'), null);
});

test('a section round keeps its alternatives with the section type', () => {
  const parsed = sectionRoundOf(JSON.stringify(round), { section: 'header', number: 1, page });

  assert.equal(parsed.type, 'header');
  assert.deepEqual(
    parsed.alternatives.map((alternative) => [alternative.id, alternative.layout, alternative.recommended]),
    [
      ['a', 'center', true],
      ['b', 'left', false],
      ['c', 'left', false],
    ],
  );
});

test('a section round is refused for an unknown section, a foreign layout, one alternative or no recommendation', () => {
  const of =
    (text, section = 'header') =>
    () =>
      sectionRoundOf(text, { section, number: 1, page });
  const [a, b] = round.alternatives;

  assert.throws(of(JSON.stringify(round), 'team'), /Abschnitt "team" gibt es in pages\/start\/page.json nicht/);
  assert.throws(
    of(roundWith({ alternatives: [a, { ...b, layout: 'split' }] })),
    /"layout" "split" gibt es für header nicht, erlaubt sind left, center/,
  );
  assert.throws(of(roundWith({ alternatives: [a] })), /zwei oder drei Alternativen/);
  assert.throws(
    of(roundWith({ alternatives: [a, { ...b, recommended: true }] })),
    /Genau eine Alternative braucht "recommended": true/,
  );
});

test('the walk starts at the first section and reads its rounds', async () => {
  const state = await startStateOf(productWithPage('start'));

  assert.deepEqual(state.errors, []);
  assert.equal(state.walk.current, 'header');
  assert.deepEqual(
    state.sectionRounds.map((parsed) => [parsed.section, parsed.number]),
    [['header', 1]],
  );
});

test('Übernehmen writes the alternative into page.json and moves on to the next section', async () => {
  const folder = productWithPage('adopt');

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' });
  const state = await startStateOf(folder);
  const written = JSON.parse(readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'));

  assert.deepEqual(written.sections[0], {
    id: 'header',
    type: 'header',
    layout: 'left',
    content: { nav: ['Sorten', 'Zutaten', 'Fragen'], button: 'Jetzt kaufen' },
    why: 'Weniger Punkte führen direkter zu den Sorten.',
  });
  assert.deepEqual(written.sections.slice(1), JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections.slice(1));
  assert.deepEqual(state.walk, { done: { header: 'adopted' }, current: 'hero' });
});

test('"Passt" keeps the section as it is and moves on to the next section', async () => {
  const folder = productWithPage('keep');

  await keepSection(folder, 'header');
  const state = await startStateOf(folder);

  assert.equal(
    readFileSync(join(folder, 'pages', 'start', 'page.json'), 'utf8'),
    readFileSync(fixture('page.json'), 'utf8'),
  );
  assert.deepEqual(state.walk, { done: { header: 'kept' }, current: 'hero' });
});

test('the explorer sections below Startseite fill one by one and the page is done after the last', async () => {
  const folder = productWithPage('explorer');

  assert.deepEqual(sectionStatesOf(await startStateOf(folder)).slice(0, 3), [
    ['header', 'running'],
    ['hero', 'open'],
    ['vorteile', 'open'],
  ]);

  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  await keepSection(folder, 'hero');
  assert.deepEqual(sectionStatesOf(await startStateOf(folder)).slice(0, 3), [
    ['header', 'done'],
    ['hero', 'done'],
    ['vorteile', 'running'],
  ]);

  for (const section of page.sections.slice(2)) await keepSection(folder, section.id);
  const state = await startStateOf(folder);
  assert.equal(state.walk.current, null);
  assert.ok(sectionStatesOf(state).every(([, value]) => value === 'done'));
  assert.equal(explorerOf('startseite', state)[2].nodes[0].result, 'Fertig');
});

test('a stray walk entry for a dropped section is ignored', async () => {
  const folder = productWithPage('dropped');
  writeFileSync(join(folder, 'pages', 'start', 'walk.json'), JSON.stringify({ team: 'kept', header: 'kept' }));

  assert.deepEqual((await startStateOf(folder)).walk, { done: { header: 'kept' }, current: 'hero' });
});

test('a done section shows no walk chips: „Passt“ there would keep the current section instead', async () => {
  const folder = productWithPage('chips');
  await adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'a' });
  const { page: adopted, walk, sectionRounds } = await startStateOf(folder);
  const chips = (marked) =>
    walkRepliesOf({
      key: 'k',
      page: adopted,
      walk,
      marked,
      newest: sectionRounds.find((r) => r.section === marked) ?? null,
    });

  assert.equal(walk.current, 'hero');
  assert.equal(chips('header'), null);
  assert.deepEqual(chips('hero'), { key: 'k:startseite:hero', texts: ['Passt', ...adopted.replies] });
});
