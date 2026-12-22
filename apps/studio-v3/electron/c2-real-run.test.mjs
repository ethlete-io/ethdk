import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pageOf, sectionRoundOf } from './page.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { boardOf, explorerOf, sectionContextOf, sectionLabelOf, sectionRoundsOf } from '../src/app/explorer-tree.ts';
import { partRecordsOf, storedPartsOf } from './parts.mjs';
import { askAbout } from './fixtures/ask.mjs';
import {
  copySectionRound,
  sectionRoundFilesOf,
  sectionRoundFixture,
  writeSectionRound,
} from './fixtures/section-round.mjs';
import { writeSplitPartsPage, writeSplitSectionRound, writeSplitSections } from './fixtures/split-parts-page.mjs';

const project = mkdtempSync(join(tmpdir(), 'studio-v3-c2-real-'));
const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const page = pageOf(readFileSync(fixture('page.json'), 'utf8'));
const stored = storedPartsOf(readFileSync(fixture('page-parts.json'), 'utf8'));

after(() => rmSync(project, { recursive: true, force: true }));

const productWith = (name, files) => {
  const folder = join(project, name);
  const start = join(folder, 'pages', 'start');
  mkdirSync(start, { recursive: true });
  copyFileSync(fixture('page.json'), join(start, 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  for (const [from, to] of files) {
    copySectionRound(from, join(start, to));
    askAbout(folder, [to.replace(/-round-\d+$/u, '')]);
  }

  return folder;
};

test('the replace round the agent wrote parses with alternatives carrying their own name and html', () => {
  const parsed = sectionRoundOf(sectionRoundFilesOf(sectionRoundFixture('c2-replace-round')), {
    section: 'sorten',
    number: 1,
    page,
    asked: page.sections.map(({ id }) => id),
  }).round;

  assert.equal(parsed.replace, true);
  assert.equal(parsed.alternatives.length, 3);
  assert.equal(parsed.alternatives.filter((alternative) => alternative.recommended).length, 1);
  assert.equal(new Set(parsed.alternatives.map((alternative) => alternative.section.name)).size, 3);
  for (const alternative of parsed.alternatives) {
    assert.notEqual(alternative.section.name, 'Produkte');
    assert.ok(alternative.section.html.length > 0);
  }
});

test('the change round the agent wrote keeps the section name', () => {
  const parsed = sectionRoundOf(sectionRoundFilesOf(sectionRoundFixture('c2-change-round')), {
    section: 'hero',
    number: 3,
    page,
    asked: page.sections.map(({ id }) => id),
  }).round;

  assert.equal(parsed.replace, false);
  assert.ok(parsed.alternatives.length >= 2 && parsed.alternatives.length <= 3);
  for (const alternative of parsed.alternatives) assert.equal(alternative.section.name, 'Bühne');
});

test('adopting a real replace alternative replaces the section and records the round', async () => {
  const folder = join(project, 'replace');
  writeSplitPartsPage(folder);
  writeSplitSectionRound(join(folder, 'pages', 'start', 'sorten-round-1'), sectionRoundFixture('c2-replace-round'));
  askAbout(folder, ['sorten']);
  const before = await startStateOf(folder);
  assert.deepEqual(before.errors, []);
  assert.equal(before.sectionRounds.length, 1);

  await adoptOption(folder, { step: 'startseite', section: 'sorten', round: 1, id: 'c' });

  assert.ok(readFileSync(join(folder, 'elements', 'sorten', 'sorten.html'), 'utf8').length > 0);
  const after = await startStateOf(folder);
  assert.equal(after.page.sections.find((section) => section.id === 'sorten').name, 'Einladung zum Shop');
  const tree = explorerOf('startseite', after)
    .flatMap((group) => group.nodes)
    .flatMap((node) => node.elements)
    .map((node) => node.name);
  assert.ok(tree.includes('Einladung zum Shop'));
  assert.equal(
    sectionContextOf(
      after.page,
      after.page.sections.find((section) => section.id === 'sorten'),
    ),
    'Startseite › Einladung zum Shop',
  );
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'pages', 'start', 'changes.json'), 'utf8')), {
    settledAt: { sorten: 1 },
  });
  assert.deepEqual((await startStateOf(folder)).sectionRounds, []);

  const labels = boardOf({ parts: after.parts, partRounds: [], page: after.page, base: null })
    .flatMap((entry) => entry.pages)
    .flatMap((entryPage) => entryPage.sections)
    .map((use) => use.section);
  assert.ok(labels.includes('Einladung zum Shop'));
});

test('previewing a replacement shows the alternative own name, not the previous one', async () => {
  const folder = productWith('replace-preview', [['c2-replace-round', 'sorten-round-1']]);
  const state = await startStateOf(folder);
  const sorten = state.page.sections.find((section) => section.id === 'sorten');
  const [round] = sectionRoundsOf(state.sectionRounds, { ...sorten, name: 'Einladung zum Shop' });

  assert.deepEqual(
    round.alternatives.map((entry) => entry.section.name),
    ['Was uns wichtig ist', 'Kurz erklärt', 'Einladung zum Shop'],
  );
});

test('a replacement named like another section gets a number in the tree and the context', async () => {
  const folder = productWith('replace-twin', []);
  const round = sectionRoundFixture('c2-replace-round');
  const twinAlternative = round.alternatives.find((alternative) => alternative.id === 'c');
  twinAlternative.name = 'Newsletter';
  twinAlternative.section.name = 'Newsletter';
  writeSectionRound(join(folder, 'pages', 'start', 'sorten-round-1'), round);
  askAbout(folder, ['sorten']);

  await adoptOption(folder, { step: 'startseite', section: 'sorten', round: 1, id: 'c' });
  const state = await startStateOf(folder);
  const tree = explorerOf('startseite', state)
    .flatMap((group) => group.nodes)
    .flatMap((node) => node.sections)
    .map((node) => node.name);

  assert.deepEqual(
    tree.filter((name) => name.startsWith('Newsletter')),
    ['Newsletter', 'Newsletter 2'],
  );
  assert.equal(
    sectionContextOf(
      state.page,
      state.page.sections.find((section) => section.id === 'sorten'),
    ),
    'Startseite › Newsletter',
  );
});

test('a replacement preview named like another section is numbered in its pin label', async () => {
  const folder = productWith('replace-twin-preview', []);
  const round = sectionRoundFixture('c2-replace-round');
  const twinAlternative = round.alternatives.find((alternative) => alternative.id === 'c');
  twinAlternative.name = 'Newsletter';
  twinAlternative.section.name = 'Newsletter';
  writeSectionRound(join(folder, 'pages', 'start', 'sorten-round-1'), round);
  askAbout(folder, ['sorten']);
  const state = await startStateOf(folder);
  const sorten = state.page.sections.find((section) => section.id === 'sorten');
  const [shownRound] = sectionRoundsOf(state.sectionRounds, { section: sorten, page: state.page });
  const twin = shownRound.alternatives.find((entry) => entry.alternative.id === 'c').section;

  const sections = state.page.sections.map((entry) => (entry.id === 'sorten' ? twin : entry));

  assert.equal(sectionLabelOf({ ...state.page, sections }, twin), 'Newsletter');
  assert.equal(
    sectionLabelOf(
      { ...state.page, sections },
      sections.find((entry) => entry.id === 'newsletter'),
    ),
    'Newsletter 2',
  );
});

test('a replacement round is headed by the target own name, with or without a note', async () => {
  const folder = productWith('replace-second-title', [['c2-replace-round', 'sorten-round-1']]);
  const state = await startStateOf(folder);
  const sorten = { ...state.page.sections.find((section) => section.id === 'sorten'), name: 'Einladung zum Shop' };
  const page = {
    ...state.page,
    sections: state.page.sections.map((entry) => (entry.id === 'sorten' ? sorten : entry)),
  };

  assert.equal(sectionRoundsOf(state.sectionRounds, { section: sorten, page })[0].title, 'Einladung zum Shop');
});

test('two sections of one name never show an id; the chip count reads 4x only above one', async () => {
  const folder = join(project, 'twin-names');
  writeSplitSections(folder, JSON.parse(readFileSync(fixture('teetime-page.json'), 'utf8')).sections);
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  const state = await startStateOf(folder);
  const teetime = state.page;
  const labels = teetime.sections.map((section) => sectionLabelOf(teetime, section));

  assert.deepEqual(
    labels.filter((label) => label.startsWith('Vorteile')),
    ['Vorteile', 'Vorteile 2'],
  );
  for (const [index, section] of teetime.sections.entries()) {
    assert.ok(!labels[index].includes(`(${section.id})`));
  }
  const uses = boardOf({ parts: state.parts, partRounds: [], page: teetime, base: null })
    .flatMap((entry) => entry.pages)
    .flatMap((entryPage) => entryPage.sections);

  assert.ok(uses.some((use) => use.count > 1 && use.countLabel === ` ${use.count}×`));
  assert.ok(uses.some((use) => use.count === 1 && use.countLabel === ''));
});
