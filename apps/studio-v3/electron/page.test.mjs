import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  askedOf,
  frameOf,
  furtherPageFileOf,
  layoutRoundOf,
  newSectionRoundFileOf,
  pageFilesOf,
  pageIdOf,
  pageIdsOf,
  pageOf,
  pageInFrameOf,
  pageOfLayoutVariantOf,
  pageWithNewSectionOf,
  sectionRoundOf,
  shownPageIdOf,
  missingPagesOf,
} from './page.mjs';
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
    assert.equal(line, 'Der Abschnitt „Kopf“ der Startseite wurde nicht übernommen: <script> ist nicht erlaubt.');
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

test('every refusal line is one sentence with the reason and no file path or section id', () => {
  const errors = [
    'pages/start/page.json ist ungültig: Abschnitt 2 ("kopf-id"): <div>: Ereignis-Attribut "onclick" ist nicht erlaubt',
    'pages/start/page.json ist ungültig: Abschnitt 1 ("kopf-id"): CSS: @import ist nicht erlaubt',
    'pages/start/page.json ist ungültig: "sections" braucht mindestens einen Abschnitt',
    'foundations/colors/colors.json ist ungültig: "--et-x" fehlt',
    'comments/c1.json ist ungültig: <b> kaputt',
    'weird.bin ist ungültig: <script> raus',
  ];
  for (const error of errors) {
    const line = refusedLineOf(error, { '#2': 'Fuß', '#1': 'Kopf' });
    assert.doesNotMatch(line, /\.json|kopf-id|\n/u, line);
    assert.match(line, /[.!?…]$/u);
  }
  assert.equal(
    refusedLineOf(errors[0], { '#2': 'Fuß' }),
    'Der Abschnitt „Fuß“ der Startseite wurde nicht übernommen: <div>: Ereignis-Attribut "onclick" ist nicht erlaubt.',
  );
  assert.match(refusedLineOf(errors[0], {}), /^Der 2\. Abschnitt der Startseite wurde nicht übernommen: /u);
  assert.equal(refusedLineOf(errors[3]), 'Studio hat die Farben nicht übernommen: "--et-x" fehlt.');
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
  assert.match(prompt, /pages\/<page id>\/layouts-round-1\.json/);
  assert.match(prompt, /never `page\.json` yourself/);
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

test('an alternative that changes area or id is refused', () => {
  const page = pageOf(pageWith(null));
  const section = page.sections[0].id;
  for (const extra of [{ area: 'top' }, { id: 'neu' }]) {
    const [key] = Object.keys(extra);

    assert.throws(
      () => sectionRoundOf(askedRound(extra), { section, number: 1, page, asked: [section] }),
      new RegExp(`ändert "${key}"`),
    );
  }
});

const newRound = (ids = ['neu-a', 'neu-b'], extra = {}) =>
  JSON.stringify({
    replies: ['Ruhiger'],
    alternatives: ids.map((id, index) => ({
      id: `alt-${index}`,
      name: `Alt ${index}`,
      why: 'x',
      recommended: index === 0,
      section: { id, name: id, purpose: 'p', html: `<p>${id}</p>`, ...extra },
    })),
  });

test('a new-section round file name names the section it follows', () => {
  assert.deepEqual(newSectionRoundFileOf('new-after-serien-round-2.json'), { section: 'serien', number: 2 });
  assert.equal(newSectionRoundFileOf('serien-round-2.json'), null);
});

test('a new-section round needs its own free section ids and a named section it follows', () => {
  const page = pageOf(pageWith(null));
  const after = page.sections[0].id;
  const of = (text, asked = [after], section = after) =>
    sectionRoundOf(text, { section, number: 1, page, asked, after: true });

  const round = of(newRound());
  assert.equal(round.after, true);
  assert.deepEqual(
    round.alternatives.map((alternative) => alternative.section.id),
    ['neu-a', 'neu-b'],
  );
  assert.throws(() => of(newRound([page.sections[1].id, 'neu-b'])), /gibt es auf der Seite schon/);
  assert.throws(() => of(newRound(['neu-a', 'neu-a'])), /eigene Abschnitts-"id"/);
  assert.throws(() => of(askedRound()), /eigene Abschnitts-"id"/);
  assert.throws(() => of(newRound(), []), /keinen Abschnitt genannt/);
  assert.throws(() => of(newRound(), [after], 'gibt-es-nicht'), /gibt es in .* nicht/);
  assert.throws(() => of(newRound(['neu-a', 'neu-b'], { area: 'top' })), /ändert "area"/);
});

test('the picked new section lands right after the one it follows, every other section byte-equal', () => {
  const text = pageWith(null);
  const page = pageOf(text);
  const after = page.sections[0].id;
  const round = sectionRoundOf(newRound(), { section: after, number: 1, page, asked: [after], after: true });
  const result = JSON.parse(pageWithNewSectionOf(text, after, round.alternatives[1]));
  const before = JSON.parse(text);

  assert.deepEqual(
    result.sections.map((entry) => entry.id),
    [after, 'neu-b', ...before.sections.slice(1).map((entry) => entry.id)],
  );
  assert.deepEqual(result.sections[0], before.sections[0]);
  assert.deepEqual(result.sections.slice(2), before.sections.slice(1));
});

const startFrame = frameOf(
  pageOf(
    JSON.stringify({
      sections: [
        { ...section('kopf', '<header>Kopf</header>'), area: 'top' },
        section('start-inhalt', '<main>Start</main>'),
        { ...section('pille', '<nav>Pille</nav>'), area: 'floating' },
      ],
      replies: ['Eine Antwort.'],
    }),
  ),
);

const furtherRound = (variants) =>
  JSON.stringify({
    name: 'Sammlung',
    replies: ['Mehr Bilder'],
    variants: variants.map(([id, sections], index) => ({
      id,
      name: `Aufbau ${id}`,
      why: 'Ein Satz.',
      recommended: index === 0,
      page: { sections, replies: ['Eine Antwort.'] },
    })),
  });

test('a further page round holds only main sections and is drawn inside the start page frame', () => {
  const round = layoutRoundOf(
    furtherRound([
      ['raster', [section('raster', '<ul>Raster</ul>')]],
      ['liste', [section('liste', '<ol>Liste</ol>'), section('filter', '<div>Filter</div>')]],
    ]),
    1,
    { frame: startFrame },
  );

  assert.equal(round.name, 'Sammlung');
  assert.deepEqual(
    round.variants[1].page.sections.map((entry) => [entry.id, entry.area ?? 'main']),
    [
      ['kopf', 'top'],
      ['liste', 'main'],
      ['filter', 'main'],
      ['pille', 'floating'],
    ],
  );
});

test('a further page variant with a section in a frame area is refused', () => {
  for (const area of ['top', 'side', 'bottom', 'floating']) {
    assert.throws(
      () =>
        layoutRoundOf(
          furtherRound([
            ['raster', [section('raster', '<ul>Raster</ul>')]],
            ['liste', [section('liste', '<ol>Liste</ol>'), { ...section('extra', '<div>x</div>'), area }]],
          ]),
          1,
          { frame: startFrame },
        ),
      /Variante 2 \("liste"\): Abschnitt "extra" liegt im Bereich/u,
      area,
    );
  }
});

test('two further page variants with the same content are refused, and a round without a start page is too', () => {
  const same = furtherRound([
    ['a', [section('a', '<ul>Raster</ul>')]],
    ['b', [section('b', '<ul>Raster</ul>')]],
  ]);

  assert.throws(
    () => layoutRoundOf(same, 1, { frame: startFrame }),
    /Aufbau a“ und „Aufbau b“ zeigen denselben Inhalt/u,
  );
  assert.throws(() => layoutRoundOf(same, 1, { frame: null }), /Startseite/u);
});

test('the picked further page stores only its main sections and shows the start page frame as it is now', () => {
  const text = furtherRound([
    ['raster', [section('raster', '<ul>Raster</ul>')]],
    ['liste', [section('liste', '<ol>Liste</ol>')]],
  ]);
  const stored = furtherPageFileOf(pageOfLayoutVariantOf(text, 'liste', { further: true }), {
    id: 'sammlung',
    file: 'pages/sammlung/page.json',
  });

  assert.equal(stored.name, 'Sammlung');
  assert.deepEqual(
    stored.sections.map((entry) => entry.id),
    ['liste'],
  );
  assert.deepEqual(
    pageInFrameOf(stored, startFrame).sections.map((entry) => entry.id),
    ['kopf', 'liste', 'pille'],
  );
  const framed = JSON.stringify({ ...stored, sections: [{ ...startFrame.sections[0] }, ...stored.sections] });
  assert.throws(
    () => furtherPageFileOf(framed, { id: 'sammlung', file: 'pages/sammlung/page.json' }),
    /pages\/sammlung\/page\.json: Abschnitt "kopf" liegt im Bereich "top"/u,
  );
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
