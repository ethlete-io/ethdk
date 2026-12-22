import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freshStepTurnOf } from './agent-session.mjs';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { pageOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';
import { gaveUpLineOf } from './turn-check.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound, sectionRoundFixture } from './fixtures/section-round.mjs';
import { writeSplitPartsPage, writeSplitSections } from './fixtures/split-parts-page.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-pages-'));
after(() => rmSync(root, { recursive: true, force: true }));

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
const startPage = JSON.parse(readFileSync(fixture('page.json'), 'utf8'));
const sectionOf = (id) => startPage.sections.find((section) => section.id === id);
const libraryPage = {
  name: 'Bibliotheksseite',
  sections: [sectionOf('header'), sectionOf('hero')],
  replies: startPage.replies,
};
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const productWithTwoPages = (folder) => {
  const start = join(folder, 'pages', 'start');
  const library = join(folder, 'pages', 'bibliotheksseite');
  mkdirSync(start, { recursive: true });
  mkdirSync(library, { recursive: true });
  copyFileSync(fixture('page.json'), join(start, 'page.json'));
  copyFileSync(fixture('page-parts.json'), join(folder, 'parts.json'));
  writeFileSync(join(library, 'page.json'), json(libraryPage));
  copySectionRound('header-round-1', join(library, 'header-round-1'));
  askAbout(folder, ['header'], 'bibliotheksseite');

  return folder;
};

const startFilesOf = (folder) =>
  ['page.json', 'changes.json'].map((file) => {
    try {
      return readFileSync(join(folder, 'pages', 'start', file), 'utf8');
    } catch {
      return null;
    }
  });

test('Studio lists every page, checks each one and shows the one asked for', async () => {
  const folder = productWithTwoPages(join(root, 'list'));
  mkdirSync(join(folder, 'pages', 'kaputt'));
  writeFileSync(join(folder, 'pages', 'kaputt', 'page.json'), json({ sections: [sectionOf('hero')] }));

  const first = await startStateOf(folder);
  assert.deepEqual(
    first.pages.map((page) => [page.id, page.name]),
    [
      ['start', 'Startseite'],
      ['bibliotheksseite', 'Bibliotheksseite'],
    ],
  );
  assert.equal(first.pageId, 'start');
  assert.deepEqual(first.sectionRounds, []);
  assert.deepEqual(first.errors, ['pages/kaputt/page.json ist ungültig: Die Seite braucht "name"']);

  const library = await startStateOf(folder, { pageId: 'bibliotheksseite' });
  assert.equal(library.pageId, 'bibliotheksseite');
  assert.equal(library.page.name, 'Bibliotheksseite');
  assert.deepEqual(
    library.page.sections.map((section) => section.id),
    ['header', 'hero'],
  );
  assert.deepEqual(
    library.sectionRounds.map((round) => [round.section, round.number]),
    [['header', 1]],
  );
});

test('a round file of a further page for a section it does not have is ignored', async () => {
  const folder = productWithTwoPages(join(root, 'missing-section'));
  copySectionRound('header-round-1', join(folder, 'pages', 'bibliotheksseite', 'footer-round-1'));
  const state = await startStateOf(folder, { pageId: 'bibliotheksseite' });

  assert.deepEqual(state.errors, []);
  assert.deepEqual(
    state.sectionRounds.map((round) => round.section),
    ['header'],
  );
});

test('a part used on two pages counts on both, and a part only on a further page still needs its record', async () => {
  const folder = join(root, 'usage');
  writeSplitPartsPage(folder);
  writeSplitSections(folder, [{ ...sectionOf('header'), id: 'seitenkopf' }, sectionOf('hero')], {
    page: 'bibliotheksseite',
    name: libraryPage.name,
  });
  const state = await startStateOf(folder);
  const primary = state.parts.find((part) => part.id === 'primary-button');

  assert.deepEqual(primary.usedOn, [
    { pageId: 'start', sectionId: 'hero' },
    { pageId: 'start', sectionId: 'newsletter' },
    { pageId: 'bibliotheksseite', sectionId: 'hero' },
  ]);
  assert.deepEqual(
    primary.usedBy.map((use) => use.sectionId),
    ['hero', 'newsletter'],
  );

  const parts = JSON.parse(readFileSync(join(folder, 'parts.json'), 'utf8'));
  delete parts.parts['header-button'];
  writeFileSync(join(folder, 'parts.json'), json(parts));
  writeSplitSections(folder, [sectionOf('hero')]);

  assert.deepEqual((await startStateOf(folder)).errors, [
    'pages/bibliotheksseite/page.html ist ungültig: elements/seitenkopf/seitenkopf.html: parts.json braucht einen Eintrag für das Teil "header-button"',
    'parts.json braucht einen Eintrag für das Teil "header-button"',
  ]);
});

test('move, drop and adopt on a further page leave the start page untouched', async () => {
  const folder = productWithTwoPages(join(root, 'actions'));
  const libraryDir = join(folder, 'pages', 'bibliotheksseite');
  const before = startFilesOf(folder);

  await adoptOption(folder, { step: 'startseite', pageId: 'bibliotheksseite', section: 'header', round: 1, id: 'b' });
  await moveSection(folder, 'hero', -1, 'bibliotheksseite');

  assert.deepEqual(startFilesOf(folder), before);
  const library = JSON.parse(readFileSync(join(libraryDir, 'page.json'), 'utf8'));
  const round = sectionRoundFixture('header-round-1');
  assert.equal(library.name, 'Bibliotheksseite');
  assert.deepEqual(
    library.sections.map((section) => section.id),
    ['hero', 'header'],
  );
  assert.equal(library.sections[1].name, round.alternatives.find((alternative) => alternative.id === 'b').section.name);
  assert.equal(existsSync(join(libraryDir, 'walk.json')), false);
  assert.deepEqual(JSON.parse(readFileSync(join(libraryDir, 'changes.json'), 'utf8')), { settledAt: { header: 1 } });
  const state = await startStateOf(folder, { pageId: 'bibliotheksseite' });
  assert.deepEqual(state.sectionRounds, []);

  await dropSection(folder, 'header', 'bibliotheksseite');
  assert.deepEqual(startFilesOf(folder), before);
  assert.deepEqual(
    JSON.parse(readFileSync(join(libraryDir, 'page.json'), 'utf8')).sections.map((section) => section.id),
    ['hero'],
  );
  await assert.rejects(dropSection(folder, 'footer', 'bibliotheksseite'), /footer/);
  await assert.rejects(dropSection(folder, 'hero', '../start'), /keine Seiten-id/);
});

test('an adopt on the start page cannot take a round of the further page with the same section', async () => {
  const folder = productWithTwoPages(join(root, 'same-section'));
  const before = startFilesOf(folder);

  await assert.rejects(
    adoptOption(folder, { step: 'startseite', section: 'header', round: 1, id: 'b' }),
    /Alternative b aus Runde 1 von header nicht gefunden/,
  );
  assert.deepEqual(startFilesOf(folder), before);
});

test('the give-up line and the read hint name the page, not the start page', () => {
  const error = 'pages/bibliotheksseite/page.json ist ungültig: Abschnitt 2 ("hero"): <script> ist nicht erlaubt';

  assert.equal(gaveUpLineOf(error), 'Studio hat die Seite „bibliotheksseite“ nicht übernommen; es bleibt, wie es war.');

  const hint = freshStepTurnOf(root, 'startseite', 'Hallo', { id: 'bibliotheksseite', name: 'Bibliotheksseite' });
  assert.match(hint, /Gezeigt ist die Bibliotheksseite \(Ordner pages\/bibliotheksseite\/\)/);
  assert.match(hint, /die Runden in pages\/bibliotheksseite\//);
  assert.doesNotMatch(hint, /walk\.json/);
  assert.doesNotMatch(hint, /pages\/start\//);
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('page:show switches the shown page, a new page becomes the shown one, and actions follow the shown page', async () => {
  const project = join(root, 'ipc');
  const folder = join(project, '.ethlete', 'design', 'teetime');
  productWithTwoPages(folder);
  writeFileSync(join(folder, 'product.json'), json({ name: 'Teetime' }));
  const previous = process.env.STUDIO_V3_PROJECT;
  process.env.STUDIO_V3_PROJECT = project;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => join(project, 'user-data') },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });
  const shownPageId = () => events.filter((event) => event.type === 'start').at(-1)?.pageId;
  const call = (name, request) => handlers.get(name)({}, { key: 'k', productId: 'teetime', ...request });
  try {
    await call('product:watch', {});
    assert.equal(shownPageId(), 'start');

    await call('page:show', { pageId: 'bibliotheksseite' });
    assert.equal(shownPageId(), 'bibliotheksseite');
    assert.equal(events.filter((event) => event.type === 'start').at(-1).page.name, 'Bibliotheksseite');

    const before = startFilesOf(folder);
    await call('section:move', { section: 'hero', delta: -1, text: 'Bibliotheksseite: Abschnitt verschoben.' });
    assert.deepEqual(startFilesOf(folder), before);
    assert.deepEqual(
      JSON.parse(readFileSync(join(folder, 'pages', 'bibliotheksseite', 'page.json'), 'utf8')).sections.map(
        (section) => section.id,
      ),
      ['hero', 'header'],
    );

    await call('page:show', { pageId: 'start' });
    assert.equal(shownPageId(), 'start');

    mkdirSync(join(folder, 'pages', 'kontakt'));
    writeFileSync(
      join(folder, 'pages', 'kontakt', 'page.json'),
      json({ name: 'Kontaktseite', sections: [sectionOf('footer')], replies: startPage.replies }),
    );
    for (let tries = 0; tries < 40 && shownPageId() !== 'kontakt'; tries++) await wait(100);
    assert.equal(shownPageId(), 'kontakt');
    assert.deepEqual(
      events
        .filter((event) => event.type === 'start')
        .at(-1)
        .pages.map((page) => page.id),
      ['start', 'bibliotheksseite', 'kontakt'],
    );

    await assert.rejects(call('page:show', { pageId: '../start' }), /keine Seiten-id/);
  } finally {
    stop();
    if (previous === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous;
  }
});

test('a further page is a free split page with its own name', () => {
  const html = '<header data-section="kopf"></header><main><section data-section="liste"></section></main>';
  const json = (data) => JSON.stringify(data);
  const read = pageOf(json({ free: true, split: true, name: ' Sammlung ' }), { id: 'sammlung', html, css: 'a{}' });

  assert.equal(read.name, 'Sammlung');
  assert.equal(read.split, true);
  assert.deepEqual(read.free, { html, css: 'a{}' });
  assert.deepEqual(
    read.sections.map((section) => section.id),
    ['kopf', 'liste'],
  );
  assert.throws(() => pageOf(json({ free: true, split: true }), { id: 'sammlung', html }), /braucht "name"/u);
  assert.throws(() => pageOf(json({ free: true, name: 'Sammlung' }), { id: 'sammlung', html }), /Nur die Startseite/u);
});
