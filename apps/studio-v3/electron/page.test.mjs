import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  askedOf,
  freePageOf,
  newSectionRoundDirOf,
  pageFilesOf,
  pageIdOf,
  pageIdsOf,
  pageOf,
  pageRoleErrorsOf,
  sectionRoundOf,
  shownPageIdOf,
  missingPagesOf,
  onlyNodesOf,
} from './page.mjs';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const PAGE_JSON = JSON.stringify({ free: true, split: true });
const OLD_PAGE_JSON = JSON.stringify({
  sections: [{ id: 'kopf', name: 'Kopf', purpose: 'p', why: 'w', html: '<p>Kopf</p>', css: '' }],
  replies: ['Ruhiger'],
});
const PAGE_HTML =
  '<header data-section="kopf" data-name="Abschnitt kopf">Kopf</header><section data-section="buehne" data-name="Abschnitt buehne"><studio-part ref="main-cta">Los</studio-part></section>';
const splitPage = () => pageOf(PAGE_JSON, { html: PAGE_HTML });

test('a page.json with sections is a named error, not a page', async () => {
  assert.throws(() => pageOf(OLD_PAGE_JSON, { html: PAGE_HTML }), /"free" fehlt/u);
  assert.throws(() => pageOf(OLD_PAGE_JSON, { id: 'sammlung', html: PAGE_HTML }), /"free" fehlt/u);
  const folder = productWith(OLD_PAGE_JSON, null);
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
  const folder = productWith(JSON.stringify({ free: true }), MAIN_CTA);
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

const productWith = (page, parts) => {
  const folder = mkdtempSync(join(tmpdir(), 'v3-page-'));
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  writeFileSync(join(folder, 'pages', 'start', 'page.json'), page);
  writeFileSync(join(folder, 'pages', 'start', 'page.html'), PAGE_HTML);
  writeFileSync(join(folder, 'pages', 'start', 'page.css'), '');
  if (parts) writeFileSync(join(folder, 'parts.json'), JSON.stringify(parts));

  return folder;
};

const MAIN_CTA = {
  parts: { 'main-cta': { name: 'Hauptbutton', kind: 'button', appearance: { variant: 'filled', size: 'md' } } },
};

test('a part ref without a record in parts.json goes back as a file error, the page still renders', async () => {
  const folder = productWith(JSON.stringify({ free: true }), null);
  try {
    const state = await startStateOf(folder);

    assert.deepEqual(state.errors, [
      'pages/start/page.html ist ungültig: parts.json braucht einen Eintrag für das Teil "main-cta"',
      'parts.json braucht einen Eintrag für das Teil "main-cta"',
    ]);
    assert.equal(state.page.sections.length, 2);
    writeFileSync(join(folder, 'parts.json'), JSON.stringify(MAIN_CTA));
    assert.deepEqual((await startStateOf(folder)).errors, []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('an invalid page.json keeps the last valid page of that folder while the error goes to the agent', async () => {
  const folder = productWith(JSON.stringify({ free: true }), MAIN_CTA);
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
  const folder = productWith(OLD_PAGE_JSON, MAIN_CTA);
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
  assert.match(prompt, /pages\/<page id>\/layouts-round-1\/<variant id>\.json/);
  assert.match(prompt, /never `page\.json` yourself/);
  assert.match(prompt, /never write a\s+foundation/i);
});

test('the prompt draws a further page of a split start page as free files', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
  const further = prompt.slice(prompt.indexOf('Asked for a further page'), prompt.indexOf('### SDK parts'));

  assert.match(further, /^Asked for a further page, draw it as a round of two or three whole variants/u);
  for (const file of ['json', 'html', 'css', 'component.ts']) assert.ok(further.includes(`- \`<id>.${file}\`:`), file);
  assert.match(further, /start page's css does not reach the content/u);
  assert.match(further, /A wish about the whole further page is its next round/u);
  assert.match(further, /A wish about one section is a section round/u);
});

test('the prompt brings the css and members of every section and component into a whole-page variant', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
  const wish = prompt.slice(prompt.indexOf('A wish about the whole start page'), prompt.indexOf("is Studio's copy of"));

  assert.match(wish, /nothing in `elements\/` or `components\/` reaches it/u);
  assert.match(wish, /`<id>\.html`: `page\.html` with the markup of each section and component inside its tag/u);
  assert.match(
    wish,
    /`<id>\.css`: first `page\.css`, then the css of each section in page order, then the css of each component/u,
  );
  assert.match(wish, /`\[data-section="<id>"\]` for `:host`/u);
  assert.match(
    wish,
    /`<id>\.component\.ts`: .*the members of `page\.component\.ts` and of every section and component class/u,
  );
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

test('a round for a section the person did not name is refused', () => {
  const page = splitPage();
  const [first, second] = page.sections;

  assert.throws(
    () => sectionRoundOf(askedRound(), { section: first.id, number: 1, page, asked: [] }),
    /keinen Abschnitt genannt/,
  );
  assert.throws(
    () => sectionRoundOf(askedRound(), { section: first.id, number: 1, page, asked: [second.id] }),
    new RegExp(`nur „${second.name}“ genannt`),
  );
  assert.equal(
    sectionRoundOf(askedRound(), { section: first.id, number: 1, page, asked: [first.id] }).round.section,
    first.id,
  );
});

test('an alternative that changes area or id is refused', () => {
  const page = splitPage();
  const section = page.sections[0].id;
  for (const extra of [{ area: 'top' }, { id: 'neu' }]) {
    const [key] = Object.keys(extra);

    const { round, errors } = sectionRoundOf(askedRound(extra), { section, number: 1, page, asked: [section] });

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
      section: { id, name: id, purpose: 'p', html: `<p>${id}</p>`, ...extra },
    })),
  );

test('a new-section round folder names the section it follows', () => {
  assert.deepEqual(newSectionRoundDirOf('new-after-serien-round-2'), { section: 'serien', number: 2 });
  assert.equal(newSectionRoundDirOf('serien-round-2'), null);
  assert.equal(newSectionRoundDirOf('new-after-serien-round-2.json'), null);
});

test('a new-section round needs a free section id and a named section it follows', () => {
  const page = splitPage();
  const after = page.sections[0].id;
  const of = (files, asked = [after], section = after) =>
    sectionRoundOf(files, { section, number: 1, page, asked, after: true });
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
  assert.throws(() => of(newRound(), []), /keinen Abschnitt genannt/);
  assert.throws(() => of(newRound(), [after], 'gibt-es-nicht'), /gibt es in .* nicht/);
  assert.match(leftOut(newRound(['neu-a', 'neu-b'], { area: 'top' })), /ändert "area"/);
});

test('missingPagesOf lists the brief pages without a folder, without the start page or duplicates', () => {
  const brief = { pages: ['Sammlung', ' Bibliothek ', 'start', 'Sammlung', '', 7] };
  assert.deepEqual(missingPagesOf(brief, ['start', 'bibliothek']), ['Sammlung']);
  assert.deepEqual(missingPagesOf(brief, ['start']), ['Sammlung', 'Bibliothek']);
  assert.deepEqual(missingPagesOf({ idea: 'x' }, ['start']), []);
  assert.deepEqual(missingPagesOf(null, []), []);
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

test('a menu or navigation sheet without a link is refused on a free page', () => {
  const stored = {
    parts: { mehr: { kind: 'menu' }, navi: { kind: 'navigation-sheet' }, los: { kind: 'button' } },
  };
  const free = freePageOf({
    html: '<section data-section="kopf"><studio-part ref="mehr">Mehr</studio-part><studio-part ref="navi">Menü<ul><li><a href="/liga">Liga</a></li></ul></studio-part><studio-part ref="los">Los</studio-part></section>',
  });
  assert.deepEqual(
    pageRoleErrorsOf(free, stored).map((error) => error.split(':')[0]),
    ['Teil "mehr"'],
  );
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

test('the check reports a studio element the page cannot show, naming element, attribute and page', () => {
  const free = freePageOf({
    html: '<section data-section="kopf"><studio-part>Los</studio-part><studio-icon name="menu" color="red"></studio-icon><studio-media kind="audio"></studio-media><p>bleibt</p></section>',
  });
  const errors = pageRoleErrorsOf(free, { parts: {} });

  assert.equal(errors.length, 3);
  assert.ok(errors.every((error) => error.startsWith('Seite "start": ')));
  assert.ok(errors.some((error) => error.includes('<studio-part> braucht "ref"')));
  assert.ok(errors.some((error) => error.includes('Attribut "color"')));
  assert.ok(errors.some((error) => error.includes('"kind" ist image oder video')));
});
