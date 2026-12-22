import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boardOf, changeRepliesOf, explorerOf, sectionContextOf } from '../src/app/explorer-tree.ts';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { startStateOf } from './product-state.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-further-tree-'));
after(() => rmSync(root, { recursive: true, force: true }));

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const { sections } = JSON.parse(readFileSync(fixture('page.json'), 'utf8'));
const FURTHER = { page: 'bibliotheksseite', name: 'Bibliotheksseite' };
const furtherSections = ['vorteile', 'hero'].map((id) => {
  const section = sections.find((candidate) => candidate.id === id);

  return { ...section, id: `bibliothek-${id}` };
});

const productOf = (name, startSections = sections) => {
  const folder = join(root, name);
  mkdirSync(folder, { recursive: true });
  writeSplitSections(folder, startSections);
  writeSplitSections(folder, furtherSections, FURTHER);
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));

  return folder;
};

test('the explorer shows one node per page under „Seiten“, start page first, each with its own elements between the shared header and footer', async () => {
  const state = await startStateOf(productOf('tree'), { pageId: FURTHER.page });
  const { nodes } = explorerOf('startseite', state).find((group) => group.id === 'pages');

  assert.deepEqual(
    nodes.map((node) => [node.pageId, node.name, node.result]),
    [
      ['start', 'Startseite', 'Fertig'],
      ['bibliotheksseite', 'Bibliotheksseite', 'Fertig'],
    ],
  );
  assert.deepEqual(
    nodes.map((node) => node.elements.map((element) => element.name)),
    [
      ['Kopf', 'Bühne', 'Vorteile', 'Produkte', 'Fragen', 'Newsletter', 'Fuß'],
      ['Kopf', 'Vorteile', 'Bühne', 'Fuß'],
    ],
  );
  assert.ok(nodes.every((node) => node.state === 'done'));
});

test('the Teile board lists a part per page and keeps a part used only on another page', async () => {
  const state = await startStateOf(
    productOf(
      'board',
      sections.filter((section) => section.id !== 'hero'),
    ),
  );
  assert.equal(state.pageId, 'start');

  const entries = boardOf({
    parts: state.parts,
    partRounds: [],
    page: state.page,
    base: null,
    pageId: state.pageId,
    pages: state.pages,
  });
  const usesOf = (id) =>
    entries
      .find((entry) => entry.id === id)
      ?.pages.map((page) => [page.name, page.total, page.sections.map((use) => use.sectionId)]);

  assert.deepEqual(usesOf('primary-button'), [
    ['Startseite', 1, ['newsletter']],
    ['Bibliotheksseite', 1, ['seite:bibliotheksseite/bibliothek-hero']],
  ]);
  assert.deepEqual(usesOf('secondary-button'), [['Bibliotheksseite', 1, ['seite:bibliotheksseite/bibliothek-hero']]]);
});

test('context and reply key of a further page name that page, not the start page', async () => {
  const folder = productOf('texts');
  const further = (await startStateOf(folder, { pageId: FURTHER.page })).page;
  const start = (await startStateOf(folder)).page;
  const section = further.sections.find(({ id }) => id === 'bibliothek-hero');
  const keyOf = (page) => changeRepliesOf({ key: 'p', page, section, rounds: [], selected: null }).key;

  assert.equal(sectionContextOf(further, section), 'Bibliotheksseite › Bühne');
  assert.notEqual(keyOf(further), keyOf(start));
});
