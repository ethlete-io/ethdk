import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boardOf, changeRepliesOf, explorerOf, sectionContextOf, walkRepliesOf } from '../src/app/explorer-tree.ts';
import { markupToShowOf } from './markup-rules.mjs';
import { keepSection, startStateOf } from './studio-ipc.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-pages-renderer-'));
after(() => rmSync(root, { recursive: true, force: true }));

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const startPage = JSON.parse(readFileSync(fixture('page.json'), 'utf8'));
const sectionOf = (id) => startPage.sections.find((section) => section.id === id);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const productOf = (name, { start = startPage } = {}) => {
  const folder = join(root, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  mkdirSync(join(folder, 'pages', 'bibliotheksseite'), { recursive: true });
  writeFileSync(join(folder, 'pages', 'start', 'page.json'), json(start));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  writeFileSync(
    join(folder, 'pages', 'bibliotheksseite', 'page.json'),
    json({ name: 'Bibliotheksseite', sections: [sectionOf('header'), sectionOf('hero')], replies: startPage.replies }),
  );

  return folder;
};

const pagesGroupOf = (state) => explorerOf('startseite', state).find((group) => group.id === 'pages');

test('the explorer shows one node per page under „Seiten“, start page first, each with its own sections', async () => {
  const folder = productOf('tree');
  for (const section of startPage.sections) await keepSection(folder, section.id);

  const state = await startStateOf(folder, { pageId: 'bibliotheksseite' });
  const nodes = pagesGroupOf(state).nodes;

  assert.deepEqual(
    nodes.map((node) => [node.pageId, node.name, node.result]),
    [
      ['start', 'Startseite', 'Fertig'],
      ['bibliotheksseite', 'Bibliotheksseite', 'Entwurf'],
    ],
  );
  assert.deepEqual(
    nodes.map((node) => node.sections.map((section) => section.id)),
    [startPage.sections.map((section) => section.id), ['header', 'hero']],
  );
  assert.deepEqual(
    nodes[1].sections.map((section) => section.state),
    ['running', 'open'],
  );
  assert.ok(nodes[0].sections.every((section) => section.state === 'done'));
});

test('the Teile board lists a part per page and keeps a part used only on another page', async () => {
  const folder = productOf('board', {
    start: { ...startPage, sections: startPage.sections.filter((section) => section.id !== 'hero') },
  });
  const state = await startStateOf(folder);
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
    ['Bibliotheksseite', 1, ['seite:bibliotheksseite/hero']],
  ]);
  assert.deepEqual(usesOf('secondary-button'), [['Bibliotheksseite', 1, ['seite:bibliotheksseite/hero']]]);
  assert.equal(entries.find((entry) => entry.id === 'secondary-button').preview.sectionId, 'hero');
});

test('contexts and reply keys of a further page name that page, not the start page', async () => {
  const folder = productOf('texts');
  const state = await startStateOf(folder, { pageId: 'bibliotheksseite' });
  const hero = state.page.sections.find((section) => section.id === 'hero');

  assert.equal(sectionContextOf(state.page, hero), 'Bibliotheksseite › Bühne');
  const change = changeRepliesOf({ key: 'p', page: state.page, section: hero, rounds: [], selected: null });
  const startChange = changeRepliesOf({
    key: 'p',
    page: (await startStateOf(folder)).page,
    section: hero,
    rounds: [],
    selected: null,
  });
  assert.notEqual(change.key, startChange.key);

  const done = { done: { header: 'kept', hero: 'kept' }, current: null };
  const startDone = walkRepliesOf({
    key: 'p',
    page: (await startStateOf(folder)).page,
    walk: done,
    marked: null,
    newest: null,
  });
  const libraryDone = walkRepliesOf({ key: 'p', page: state.page, walk: done, marked: null, newest: null });
  assert.notEqual(libraryDone.key, startDone.key);
});

test('a markup finding reported on one page is not reported again after a switch to another page and back', () => {
  const section = { id: 'kopf', name: 'Kopf', purpose: 'p', why: 'w', html: '<div class="cta">Los</div>', css: '' };
  const parts = [{ id: 'primary-button', kind: 'button', appearance: {}, inherited: true, planned: [], usedBy: [] }];
  const stateOn = (pageId, sections) => ({
    base: 'sdk',
    pageId,
    page: { name: pageId, sections, replies: [] },
    walk: { done: {}, current: null },
    parts,
  });
  const reported = new Set();
  const show = (state) => markupToShowOf({ state, knownEtVars: new Set(), reported }).map((finding) => finding.key);

  assert.deepEqual(show(stateOn('start', [section])), ['drawn-button:kopf:cta/div']);
  assert.deepEqual(show(stateOn('bibliotheksseite', [section])), ['drawn-button:kopf:cta/div']);
  assert.deepEqual(show(stateOn('start', [section])), []);
  assert.deepEqual(show(stateOn('bibliotheksseite', [])), []);
  assert.deepEqual(show(stateOn('start', [section])), []);
});
