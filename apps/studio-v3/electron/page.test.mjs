import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pageOf, sectionRoundOf } from './page.mjs';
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
    assert.match(
      refusedLineOf(state.errors[0]),
      /^Studio hat „Startseite“ nicht übernommen: .*Der Agent korrigiert es\.$/,
    );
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
