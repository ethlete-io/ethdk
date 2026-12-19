import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { askedOf, pageFilesOf, pageIdOf, pageIdsOf, pageOf, sectionRoundOf, shownPageIdOf } from './page.mjs';
import { refusedLineOf, startStateOf } from './studio-ipc.mjs';

const section = (id, html, css = '') => ({
  id,
  name: `Abschnitt ${id}`,
  purpose: 'Ein Zweck.',
  why: 'Ein Satz.',
  html,
  css,
});

const pageWith = (extra) =>
  JSON.stringify({
    sections: [
      section('kopf', '<header class="bar"><studio-logo></studio-logo></header>', '.bar { display: flex; }'),
      section('buehne', '<section><h1>Überschrift</h1><studio-part ref="main-cta">Los</studio-part></section>'),
      ...(extra ? [extra] : []),
    ],
    replies: ['Ruhiger'],
  });

test('a valid page keeps its free sections in order', () => {
  const page = pageOf(pageWith(null));

  assert.deepEqual(
    page.sections.map((entry) => [entry.id, entry.name]),
    [
      ['kopf', 'Abschnitt kopf'],
      ['buehne', 'Abschnitt buehne'],
    ],
  );
});

test('a section without name and html is refused', () => {
  assert.throws(() => pageOf(pageWith({ id: 'fuss', why: 'x' })), /Abschnitt 3 \("fuss"\) braucht "name"/);
});

test('the validator refuses a script tag, an unknown element, a URL and url() in CSS', () => {
  assert.throws(() => pageOf(pageWith(section('x', '<script>alert(1)</script>'))), /<script> ist nicht erlaubt/);
  assert.throws(() => pageOf(pageWith(section('x', '<marquee>Hi</marquee>'))), /<marquee> ist nicht erlaubt/);
  assert.throws(
    () => pageOf(pageWith(section('x', '<a href="https://example.com">Hi</a>'))),
    /Adresse "href" ist nicht erlaubt/,
  );
  assert.throws(() => pageOf(pageWith(section('x', '<div src="x.png"></div>'))), /Adresse "src" ist nicht erlaubt/);
  assert.throws(
    () => pageOf(pageWith(section('x', '<div class="bg"></div>', '.bg { background: url(x.png); }'))),
    /CSS: Adressen \(url, image-set\) sind nicht erlaubt/,
  );
});

test('a round alternative without a whole section body is refused', () => {
  const page = pageOf(pageWith(null));
  const round = (alternative) =>
    JSON.stringify({
      alternatives: [
        { id: 'a', name: 'A', why: 'x', recommended: true, section: { name: 'A', purpose: 'p', html: '<p>A</p>' } },
        alternative,
      ],
    });

  assert.throws(
    () =>
      sectionRoundOf(round({ id: 'b', name: 'B', why: 'x' }), {
        section: 'kopf',
        number: 1,
        page,
        asked: ['kopf'],
      }),
    /Alternative 2 \("b"\) braucht einen Abschnitt/,
  );
});

test('a page without replies is refused, so the draft gets reply chips', () => {
  const page = JSON.parse(pageWith(null));
  delete page.replies;

  assert.throws(() => pageOf(JSON.stringify(page)), /"replies" braucht ein bis drei kurze Antworten/);
});

test('a page keeps its replies for the chat chips', () => {
  assert.deepEqual(pageOf(pageWith(null)).replies, ['Ruhiger']);
});

const productWith = (page, parts) => {
  const folder = mkdtempSync(join(tmpdir(), 'v3-page-'));
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  writeFileSync(join(folder, 'pages', 'start', 'page.json'), page);
  if (parts) writeFileSync(join(folder, 'parts.json'), JSON.stringify(parts));

  return folder;
};

const MAIN_CTA = {
  parts: { 'main-cta': { name: 'Hauptbutton', kind: 'button', appearance: { variant: 'filled', size: 'md' } } },
};

test('a part ref without a record in parts.json goes back as a file error, the page still renders', async () => {
  const folder = productWith(pageWith(null), null);
  try {
    const state = await startStateOf(folder);

    assert.deepEqual(state.errors, ['parts.json braucht einen Eintrag für das Teil "main-cta"']);
    assert.equal(state.page.sections.length, 2);
    writeFileSync(join(folder, 'parts.json'), JSON.stringify(MAIN_CTA));
    assert.deepEqual((await startStateOf(folder)).errors, []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('an invalid page.json keeps the last valid page of that folder while the error goes to the agent', async () => {
  const folder = productWith(pageWith(null), MAIN_CTA);
  try {
    const valid = (await startStateOf(folder)).page;
    writeFileSync(join(folder, 'pages', 'start', 'page.json'), pageWith(section('x', '<script>alert(1)</script>')));
    const state = await startStateOf(folder);

    assert.deepEqual(state.page, valid);
    assert.equal(state.errors.length, 1);
    assert.match(state.errors[0], /^pages\/start\/page\.json ist ungültig: .*<script> ist nicht erlaubt/);
    const line = refusedLineOf(state.errors[0], { x: 'Kopf' });
    assert.equal(
      line,
      'Der Abschnitt „Kopf“ der Startseite enthielt etwas, das Studio nicht anzeigen darf. Der Agent baut ihn neu.',
    );
    assert.doesNotMatch(line, /[<>]|script|"x"/u);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('an invalid page.json in a folder with no valid page before shows no page', async () => {
  const folder = productWith(pageWith(section('x', '<marquee>Hi</marquee>')), MAIN_CTA);
  try {
    const state = await startStateOf(folder);

    assert.equal(state.page, null);
    assert.equal(state.errors.length, 1);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('every refusal line is plain German: no tag, id, attribute or file path', () => {
  const errors = [
    'pages/start/page.json ist ungültig: Abschnitt 2 ("kopf-id"): <div>: Ereignis-Attribut "onclick" ist nicht erlaubt',
    'pages/start/page.json ist ungültig: Abschnitt 1 ("kopf-id"): CSS: @import ist nicht erlaubt',
    'pages/start/page.json ist ungültig: "sections" braucht mindestens einen Abschnitt',
    'foundations/colors/colors.json ist ungültig: "--et-x" fehlt',
    'comments/c1.json ist ungültig: <b> kaputt',
    'weird.bin ist ungültig: <script> raus',
    'parts.json braucht einen Eintrag für das Teil "main-cta"',
  ];
  for (const error of errors) {
    const line = refusedLineOf(error, { '#2': 'Fuß', '#1': 'Kopf' });
    assert.doesNotMatch(line, /[<>]|kopf-id|onclick|--et-|\.json|main-cta|script/u, line);
    assert.match(line, /Agent/u);
  }
  assert.match(refusedLineOf(errors[0], { '#2': 'Fuß' }), /^Der Abschnitt „Fuß“/u);
  assert.match(refusedLineOf(errors[0], {}), /^Der 2\. Abschnitt/u);
});

test('a further page names itself and the start page is the Startseite', () => {
  const library = JSON.stringify({ name: ' Bibliotheksseite ', ...JSON.parse(pageWith(null)) });

  assert.equal(pageOf(pageWith(null)).name, 'Startseite');
  assert.equal(pageOf(library, { id: 'bibliotheksseite' }).name, 'Bibliotheksseite');
  assert.throws(() => pageOf(pageWith(null), { id: 'bibliotheksseite' }), /"name"/);
});

test('a page id comes from the page name and pages list the start page first', () => {
  assert.equal(pageIdOf('Bibliotheksseite'), 'bibliotheksseite');
  assert.equal(pageIdOf('Über uns & Kontakt'), 'ueber-uns-kontakt');
  assert.deepEqual(pageIdsOf(['kontakt', 'start', 'Bad Name', 'bibliothek']), ['start', 'bibliothek', 'kontakt']);
  assert.deepEqual(pageFilesOf('bibliothek'), {
    dir: 'pages/bibliothek',
    page: 'pages/bibliothek/page.json',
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
  assert.match(prompt, /pages\/<page id>\/page\.json/);
  assert.match(prompt, /never write a\s+foundation/i);
});

const askedRound = (extra = {}) =>
  JSON.stringify({
    replies: ['Ruhiger'],
    alternatives: ['a', 'b'].map((id) => ({
      id,
      name: id,
      why: 'x',
      recommended: id === 'a',
      section: { name: id, purpose: 'p', html: `<p>${id}</p>`, ...extra },
    })),
  });

test('askedOf reads the section ids and ignores anything else', () => {
  assert.deepEqual(askedOf({ asked: ['a', 'a', '', 3, 'b'] }), ['a', 'b']);
  assert.deepEqual(askedOf({ asked: 'a' }), []);
  assert.deepEqual(askedOf(null), []);
});

test('a round for a section the person did not name is refused', () => {
  const page = pageOf(pageWith(null));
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
    sectionRoundOf(askedRound(), { section: first.id, number: 1, page, asked: [first.id] }).section,
    first.id,
  );
});

test('an alternative that changes area, anchor or id is refused', () => {
  const page = pageOf(pageWith(null));
  const section = page.sections[0].id;
  for (const extra of [{ area: 'top' }, { anchor: 'top-end' }, { id: 'neu' }]) {
    const [key] = Object.keys(extra);

    assert.throws(
      () => sectionRoundOf(askedRound(extra), { section, number: 1, page, asked: [section] }),
      new RegExp(`ändert "${key}"`),
    );
  }
});
