import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  freePageTreeOf,
  askedOf,
  freePageOf,
  newSectionRoundDirOf,
  sectionRoundDirOf,
  pageFilesOf,
  pageIdOf,
  pageIdsOf,
  pageOf,
  sectionRoundOf,
  shownPageIdOf,
  missingPagesOf,
  onlyNodesOf,
} from './page.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { VOCABULARY_BLOCKS } from './vocabulary-prompt.mjs';

const PAGE_JSON = JSON.stringify({ free: true, split: true });
const OLD_PAGE_JSON = JSON.stringify({
  sections: [{ id: 'kopf', name: 'Kopf', purpose: 'p', why: 'w', html: '<p>Kopf</p>', css: '' }],
  replies: ['Ruhiger'],
});
const PAGE_HTML =
  '<header data-section="kopf" data-name="Abschnitt kopf">Kopf</header><section data-section="buehne" data-name="Abschnitt buehne"><button et-button>Los</button></section>';
const splitPage = () => pageOf(PAGE_JSON, { html: PAGE_HTML });

test('a page.json with sections is a named error, not a page', async () => {
  assert.throws(() => pageOf(OLD_PAGE_JSON, { html: PAGE_HTML }), /"free" fehlt/u);
  assert.throws(() => pageOf(OLD_PAGE_JSON, { id: 'sammlung', html: PAGE_HTML }), /"free" fehlt/u);
  const folder = productWith(OLD_PAGE_JSON);
  try {
    const state = await startStateOf(folder);

    assert.equal(state.page, null);
    assert.deepEqual(state.pages, []);
    assert.equal(state.errors.length, 1);
    assert.match(state.errors[0], /^pages\/start\/page\.json ist ungültig: "free" fehlt/u);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a round for a further page names the start page that is not split yet, and its pick writes nothing', async () => {
  const folder = productWith(JSON.stringify({ free: true }));
  try {
    const round = join(folder, 'pages', 'sammlung', 'layouts-round-1');
    mkdirSync(round, { recursive: true });
    writeFileSync(join(round, 'a.json'), JSON.stringify({ name: 'A', why: 'x', page: { name: 'Sammlung' } }));
    writeFileSync(join(round, 'a.html'), '<section data-section="liste">Liste</section>');
    writeFileSync(join(round, 'a.css'), '');
    const { errors, pages } = await startStateOf(folder);

    assert.deepEqual(errors, [
      'pages/sammlung/layouts-round-1 ist ungültig: Die Startseite ist noch nicht in Abschnitte aufgeteilt',
    ]);
    assert.deepEqual(
      pages.map(({ id }) => id),
      ['start'],
    );
    await assert.rejects(
      adoptOption(folder, { step: 'startseite', pageId: 'sammlung', round: 1, id: 'a' }),
      /^Error: Die Startseite ist noch nicht in Abschnitte aufgeteilt$/u,
    );
    assert.equal(existsSync(join(folder, 'pages', 'sammlung', 'page.json')), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a valid page keeps its free sections in order', () => {
  const page = splitPage();

  assert.deepEqual(
    page.sections.map((entry) => [entry.id, entry.name]),
    [
      ['kopf', 'Abschnitt kopf'],
      ['buehne', 'Abschnitt buehne'],
    ],
  );
});

const filesOf = (alternatives) =>
  alternatives.map(({ id, ...data }) => ({ id, text: JSON.stringify(data), html: `<p>${id}</p>`, css: '' }));

const productWith = (page) => {
  const folder = mkdtempSync(join(tmpdir(), 'v3-page-'));
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  writeFileSync(join(folder, 'pages', 'start', 'page.json'), page);
  writeFileSync(join(folder, 'pages', 'start', 'page.html'), PAGE_HTML);
  writeFileSync(join(folder, 'pages', 'start', 'page.css'), '');

  return folder;
};

test('an invalid page.json keeps the last valid page of that folder while the error goes to the agent', async () => {
  const folder = productWith(JSON.stringify({ free: true }));
  try {
    const valid = (await startStateOf(folder)).page;
    writeFileSync(join(folder, 'pages', 'start', 'page.json'), OLD_PAGE_JSON);
    const state = await startStateOf(folder);

    assert.deepEqual(state.page, valid);
    assert.equal(state.errors.length, 1);
    assert.match(state.errors[0], /^pages\/start\/page\.json ist ungültig: "free" fehlt/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('an invalid page.json in a folder with no valid page before shows no page', async () => {
  const folder = productWith(OLD_PAGE_JSON);
  try {
    const state = await startStateOf(folder);

    assert.equal(state.page, null);
    assert.equal(state.errors.length, 1);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a further page names itself and the start page is the Startseite', () => {
  const library = JSON.stringify({ ...JSON.parse(PAGE_JSON), name: ' Bibliotheksseite ' });

  assert.equal(splitPage().name, 'Startseite');
  assert.equal(pageOf(library, { id: 'bibliotheksseite', html: PAGE_HTML }).name, 'Bibliotheksseite');
  assert.throws(() => pageOf(PAGE_JSON, { id: 'bibliotheksseite', html: PAGE_HTML }), /"name"/);
});

test('a page id comes from the page name and pages list the start page first', () => {
  assert.equal(pageIdOf('Bibliotheksseite'), 'bibliotheksseite');
  assert.equal(pageIdOf('Über uns & Kontakt'), 'ueber-uns-kontakt');
  assert.deepEqual(pageIdsOf(['kontakt', 'start', 'Bad Name', 'bibliothek']), ['start', 'bibliothek', 'kontakt']);
  assert.deepEqual(pageFilesOf('bibliothek'), {
    dir: 'pages/bibliothek',
    page: 'pages/bibliothek/page.json',
    html: 'pages/bibliothek/page.html',
    css: 'pages/bibliothek/page.css',
    changes: 'pages/bibliothek/changes.json',
  });
  assert.throws(() => pageFilesOf('../start'));
});

test('the shown page is the requested one, else the start page', () => {
  const pages = [{ id: 'start' }, { id: 'bibliothek' }];

  assert.equal(shownPageIdOf(pages), 'start');
  assert.equal(shownPageIdOf(pages, 'bibliothek'), 'bibliothek');
  assert.equal(shownPageIdOf(pages, 'weg'), 'start');
  assert.equal(shownPageIdOf([]), null);
});

test('the prompt lets the person ask for a further page after the start page', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.doesNotMatch(prompt, /files in `pages\/start\/` and, for part/);
  assert.match(prompt, /## Further pages/);
  assert.match(prompt, /`pages\/<page id>\/layouts-round-1\/`/);
  assert.match(prompt, /never write `page\.json` yourself/i);
  assert.match(prompt, /never write a\s+foundation/i);
});

test('the prompt draws a further page of a split start page as free files', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
  const further = prompt.slice(prompt.indexOf('Asked for a further page'));

  assert.match(further, /^Asked for a further page, draw it as a round of whole variants/u);
  for (const file of ['json', 'html', 'css', 'component.ts']) assert.ok(further.includes(`- \`<id>.${file}\`:`), file);
  assert.match(further, /start page's css does not reach the content/u);
  assert.match(further, /A wish about the whole further page is answered with whole variants/u);
  assert.match(further, /A wish about one section is a section round/u);
});

const promptText = () => readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');

test('the prompt starts a whole-page variant from the page and keeps the tag of every part that stays', () => {
  const prompt = promptText();
  const wish = prompt.slice(prompt.indexOf('A wish about the whole start page'), prompt.indexOf("is Studio's copy of"));

  assert.doesNotMatch(wish, /reaches it|stays empty|bring every section|with the markup of each section/u);
  assert.match(
    wish,
    /Start from `page\.html` \(a further page: `content\.html`\), keep the tag of every section and component/u,
  );
  assert.match(wish, /without its `studio-\*` mark/u);
});

test('the prompt places a component the product has by its tag, on a further page too', () => {
  const prompt = promptText();

  assert.doesNotMatch(prompt.slice(prompt.indexOf('Asked for a further page')), /write its markup|`data-component`/u);
  assert.match(prompt, /a component the product has, placed by its tag with its inputs/u);
  assert.match(prompt, /each new component of your list carries `data-component=/u);
});

const askedRound = (extra = {}) =>
  filesOf(
    ['a', 'b'].map((id) => ({
      id,
      name: id,
      why: 'x',
      recommended: id === 'a',
      ...(id === 'a' ? { replies: ['Ruhiger'] } : {}),
      section: { name: id, purpose: 'p', html: `<p>${id}</p>`, ...extra },
    })),
  );

test('askedOf reads the section ids and ignores anything else', () => {
  assert.deepEqual(askedOf({ asked: ['a', 'a', '', 3, 'b'] }), ['a', 'b']);
  assert.deepEqual(askedOf({ asked: 'a' }), []);
  assert.deepEqual(askedOf(null), []);
});

test('a round stands for every section of the page, also one the person did not mark', () => {
  const page = splitPage();
  for (const { id } of page.sections) {
    assert.equal(sectionRoundOf(askedRound(), { section: id, number: 1, page }).round.section, id);
  }
});

test('an alternative that changes area or id is refused', () => {
  const page = splitPage();
  const section = page.sections[0].id;
  for (const extra of [{ area: 'top' }, { id: 'neu' }]) {
    const [key] = Object.keys(extra);

    const { round, errors } = sectionRoundOf(askedRound(extra), { section, number: 1, page });

    assert.equal(round, null);
    assert.equal(errors.length, 2);
    assert.match(errors[0].message, new RegExp(`ändert "${key}"`));
  }
});

const newRound = (ids = ['neu-a', 'neu-b'], extra = {}) =>
  filesOf(
    ids.map((id, index) => ({
      id: `alt-${index}`,
      name: `Alt ${index}`,
      why: 'x',
      recommended: index === 0,
      ...(index === 0 ? { replies: ['Ruhiger'] } : {}),
      section: { id, after: splitPage().sections[0].id, name: id, purpose: 'p', html: `<p>${id}</p>`, ...extra },
    })),
  );

test('a round of new sections has one folder name, which is no section of a page', () => {
  assert.deepEqual(newSectionRoundDirOf('new-sections-round-2'), { section: 'new-sections', number: 2 });
  assert.equal(newSectionRoundDirOf('serien-round-2'), null);
  assert.equal(sectionRoundDirOf('new-sections-round-2'), null);
  assert.equal(newSectionRoundDirOf('new-sections-round-2.json'), null);
});

test('a new-section round needs a free section id and a named section it follows', () => {
  const page = splitPage();
  const after = page.sections[0].id;
  const of = (files) => sectionRoundOf(files, { section: 'new-sections', number: 1, page, after: true });
  const leftOut = (files) =>
    of(files)
      .errors.map((error) => error.message)
      .join('\n');

  const { round } = of(newRound());
  assert.equal(round.after, true);
  assert.deepEqual(
    round.alternatives.map((alternative) => alternative.section.id),
    ['neu-a', 'neu-b'],
  );
  assert.match(leftOut(newRound([page.sections[1].id, 'neu-b'])), /gibt es auf der Seite schon/);
  assert.equal(leftOut(newRound(['neu-a', 'neu-a'])), '');
  assert.deepEqual(
    of(newRound(['neu-a', 'neu-a'])).round.alternatives.map((alternative) => alternative.id),
    ['alt-0', 'alt-1'],
  );
  assert.match(leftOut(askedRound()), /eigene Abschnitts-"id"/);
  assert.equal(round.alternatives[0].section.after, after);
  assert.match(leftOut(newRound(['neu-a'], { after: undefined })), /in "section" ein "after"/);
  assert.match(leftOut(newRound(['neu-a'], { after: 'gibt-es-nicht' })), /aus "after" gibt es auf der Seite nicht/);
  assert.match(leftOut(newRound(['neu-a', 'neu-b'], { area: 'top' })), /ändert "area"/);
});

test('missingPagesOf lists the brief pages without a folder, without the start page or duplicates', () => {
  const brief = { pages: ['Sammlung', ' Bibliothek ', 'start', 'Sammlung', '', 7] };
  assert.deepEqual(missingPagesOf(brief, ['start', 'bibliothek']), ['Sammlung']);
  assert.deepEqual(missingPagesOf(brief, ['start']), ['Sammlung', 'Bibliothek']);
  assert.deepEqual(missingPagesOf({ idea: 'x' }, ['start']), []);
  assert.deepEqual(missingPagesOf(null, []), []);
});

for (const [product, { pages, folder, left }] of Object.entries({
  collection: {
    pages: ['Ganze Sammlung mit Filtern', 'Seite zu einem Titel', 'Suche'],
    folder: 'ganze-sammlung',
    left: ['Seite zu einem Titel', 'Suche'],
  },
  workshop: { pages: ['Team und Ausbildung', 'Anfahrt'], folder: 'team', left: ['Anfahrt'] },
}))
  test(`${product}: a page built under a shorter name than the brief's is not missing`, () => {
    assert.deepEqual(missingPagesOf({ pages }, ['start', folder]), left);
  });

test('a page folder stands for one page of the brief only, and for none when two fit', () => {
  const pages = ['Kurse', 'Kurse buchen', 'Kurse absagen'];

  assert.deepEqual(missingPagesOf({ pages }, ['kurse']), ['Kurse buchen', 'Kurse absagen']);
  assert.deepEqual(missingPagesOf({ pages: pages.slice(1) }, ['kurse']), ['Kurse buchen', 'Kurse absagen']);
  assert.deepEqual(missingPagesOf({ pages: ['Kurse'] }, ['kurse-archiv']), ['Kurse']);
});

test('startStateOf reports the brief pages that have no folder yet', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'brief-pages-'));
  try {
    mkdirSync(join(folder, 'start'), { recursive: true });
    mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
    writeFileSync(join(folder, 'start', 'brief.json'), JSON.stringify({ pages: ['Sammlung', 'Filter'] }));
    assert.deepEqual((await startStateOf(folder)).missingPages, ['Sammlung', 'Filter']);
    mkdirSync(join(folder, 'pages', 'sammlung'), { recursive: true });
    assert.deepEqual((await startStateOf(folder)).missingPages, ['Filter']);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a free page section declares the device it exists on with data-only, phone or desktop only', () => {
  const page = freePageOf({
    html: '<header data-section="kopf"><nav data-only="desktop">Start</nav></header><nav data-section="leiste" data-name="Leiste" data-only="phone">Start</nav><main data-section="inhalt">Text</main>',
  });
  assert.deepEqual(page.sections, [
    { id: 'kopf', name: 'kopf' },
    { id: 'leiste', name: 'Leiste', only: 'phone' },
    { id: 'inhalt', name: 'inhalt' },
  ]);
  assert.throws(
    () => freePageOf({ html: '<nav data-section="leiste" data-only="mobile">Start</nav>' }),
    /data-only="mobile".*"phone" oder "desktop"/u,
  );
  assert.throws(
    () => freePageOf({ html: '<main data-section="inhalt"><aside data-only="tablet">Tipp</aside></main>' }),
    /data-only="tablet"/u,
  );
});

test('one section id twice names the way out: two sections with one data-only each', () => {
  assert.throws(
    () =>
      freePageOf({
        html: '<nav data-section="navigation">A</nav><main data-section="inhalt">Text</main><nav data-section="navigation">A</nav>',
      }),
    /data-section="navigation" steht mehrmals.*zwei Abschnitte mit eigener id und je einem data-only="desktop" und data-only="phone"/u,
  );
});

test('onlyNodesOf names the declared nodes per device for the review turn', () => {
  assert.deepEqual(
    onlyNodesOf(
      '<header data-section="kopf"><nav class="top-nav x" data-only="desktop">A</nav></header><nav data-section="leiste" data-name="Leiste" data-only="phone">A</nav><aside data-only="desktop">B</aside>',
    ),
    { phone: ['Leiste'], desktop: ['nav.top-nav', 'aside'] },
  );
});

test('a row of data can choose the icon', () => {
  const errors = [];
  const [{ children }] = freePageTreeOf(
    '@for (one of wege(); track one.ziel) {<studio-icon [name]="one.zeichen" class="big" />}',
    errors,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(children, [{ kind: 'icon', name: 'one.zeichen', className: 'big' }]);
  assert.match(VOCABULARY_BLOCKS['studio-elements'](), /`studio-icon` \([^)]*\[name\]/u);
});
