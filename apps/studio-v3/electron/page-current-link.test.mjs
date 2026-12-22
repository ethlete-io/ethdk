import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { frameOf, pageInFrameOf, pageOf } from './page.mjs';
import { markAsked } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

const r2 = fileURLToPath(new URL('./fixtures/cases/r2-tomflix/.ethlete/design/tomflix/', import.meta.url));
const read = (id) => readFileSync(join(r2, 'pages', id, 'page.json'), 'utf8');
const startPage = pageOf(read('start'));
const sammlung = pageOf(read('sammlung'), { id: 'sammlung' });
const root = mkdtempSync(join(tmpdir(), 'studio-v3-current-link-'));
after(() => rmSync(root, { recursive: true, force: true }));

const activeLinksOf = (page) =>
  page.sections
    .filter((section) => section.area === 'top')
    .flatMap((section) => [...section.html.matchAll(/<a\b[^>]*class="[^"]*\bis-active\b[^"]*"[^>]*>([^<]*)<\/a>/gu)])
    .map((match) => match[1]);

test('the shared header of the Sammlung page marks Sammlung, not Start', () => {
  const page = pageInFrameOf(sammlung, frameOf(startPage), 'sammlung');
  assert.deepEqual(activeLinksOf(page), ['Sammlung']);
});

test('the start page keeps Start as its current link', () => {
  assert.deepEqual(activeLinksOf(startPage), ['Start']);
});

test('the frame of the start page is not changed by a further page', () => {
  pageInFrameOf(sammlung, frameOf(startPage), 'sammlung');
  assert.deepEqual(activeLinksOf(startPage), ['Start']);
});

const mainSection = {
  id: 'start-inhalt',
  name: 'Inhalt',
  purpose: 'Inhalt.',
  why: 'Inhalt.',
  html: '<main><p>Start</p></main>',
};
const headerOf = (html) => `<header>${html}</header>`;
const topHtmlOf = (html, pageId = 'sammlung', name = 'Sammlung') => {
  const frame = frameOf(
    pageOf(
      JSON.stringify({
        replies: ['Mehr'],
        sections: [
          { id: 'kopf', area: 'top', name: 'Kopf', purpose: 'Kopf.', why: 'Kopf.', html: headerOf(html) },
          mainSection,
        ],
      }),
    ),
  );
  const page = pageInFrameOf(
    pageOf(
      JSON.stringify({
        name,
        replies: ['Mehr'],
        sections: [
          { id: 'inhalt', name: 'Inhalt', purpose: 'Inhalt.', why: 'Inhalt.', html: '<main><p>Inhalt</p></main>' },
        ],
      }),
      { id: pageId },
    ),
    frame,
    pageId,
  );
  const dom = new JSDOM(page.sections.find((section) => section.id === 'kopf').html);

  return dom.window.document;
};
const currentOf = (document) =>
  [...document.querySelectorAll('[aria-current="page"]')].map((element) => element.textContent.trim());
const activeOf = (document) =>
  [...document.querySelectorAll('.is-active, .active')].map((element) => element.textContent.trim());

test('a data-page link of another text than the page name gets the current state', () => {
  const document = topHtmlOf(
    '<nav><a data-page="start" class="link is-active">Start</a><a data-page="sammlung" class="link">Filme</a></nav>',
  );
  assert.deepEqual(activeOf(document), ['Filme']);
  assert.deepEqual(currentOf(document), ['Filme']);
});

test('an entity-encoded link text does not matter with data-page', () => {
  const document = topHtmlOf(
    '<nav><a data-page="start" class="link is-active">Start</a><a data-page="ueber-uns" class="link">&#220;ber uns</a></nav>',
    'ueber-uns',
    'Über uns',
  );
  assert.deepEqual(activeOf(document), ['Über uns']);
});

test('attribute order, a second class attribute and single quotes do not matter', () => {
  const document = topHtmlOf(
    `<nav><a aria-label="Current page" data-page='start' class='link is-active'>Start</a><a class="link" data-page="sammlung" aria-label="Sammlung">Sammlung</a></nav>`,
  );
  assert.deepEqual(activeOf(document), ['Sammlung']);
  assert.deepEqual(currentOf(document), ['Sammlung']);
  assert.equal(document.querySelectorAll('a')[0].getAttribute('aria-label'), 'Current page');
});

test('a second nav without data-page stays as written', () => {
  const document = topHtmlOf(
    '<nav><a data-page="start" class="is-active">Start</a><a data-page="sammlung">Sammlung</a></nav><nav class="filter"><a class="is-active">Alle</a><a>Sammlung</a></nav>',
  );
  assert.deepEqual(activeOf(document), ['Sammlung', 'Alle']);
});

test('page links built as SDK buttons get the current state', () => {
  const document = topHtmlOf(
    '<nav><studio-part ref="nav-button" data-page="start" class="is-active">Start</studio-part><studio-part ref="nav-button" data-page="sammlung">Filme</studio-part></nav>',
  );
  assert.deepEqual(activeOf(document), ['Filme']);
  assert.deepEqual(currentOf(document), ['Filme']);
});

test('every navigation of a page marks its own link: header, footer and phone bar', () => {
  const nav = (tag, name) =>
    `<${tag} class="${name}"><a data-page="start" class="is-active">Start</a><a data-page="sammlung">Sammlung</a></${tag}>`;
  const document = topHtmlOf(`${nav('nav', 'oben')}${nav('nav', 'fuss')}${nav('div', 'leiste')}`);
  assert.deepEqual(activeOf(document), ['Sammlung', 'Sammlung', 'Sammlung']);
  assert.deepEqual(currentOf(document), ['Sammlung', 'Sammlung', 'Sammlung']);
});

test('a logo link to the start page does not take the mark of the navigation link', () => {
  const links = '<a data-page="start" class="is-active">Start</a><a data-page="sammlung">Sammlung</a>';
  const logo = '<a data-page="start" class="logo">Logo</a>';
  for (const html of [`${logo}<nav>${links}</nav>`, `<nav>${logo}${links}</nav>`]) {
    const document = topHtmlOf(html, 'start', 'Start');
    assert.deepEqual(activeOf(document), ['Start']);
    assert.deepEqual(currentOf(document), ['Start']);
  }
});

test('without data-page the nav link with the page name stays the fallback', () => {
  const document = topHtmlOf('<nav><a class="is-active">Start</a><a>Sammlung</a></nav>');
  assert.deepEqual(activeOf(document), ['Sammlung']);
});

const kopfAlternative = (link) => ({
  name: 'Balken',
  why: 'Ein Balken.',
  recommended: true,
  section: {
    name: 'Kopfzeile',
    purpose: 'Navigation.',
    html: `<header class="b"><nav class="wege">${link}</nav></header>`,
    css: '.b { display: flex; }',
  },
});

const previewHtmlOf = async (name, alternative) => {
  const folder = join(root, name);
  cpSync(r2, folder, { recursive: true });
  rmSync(join(folder, 'pages', 'start', 'layouts-round-1'), { recursive: true });
  const round = join(folder, 'pages', 'start', 'kopf-round-1');
  mkdirSync(round, { recursive: true });
  writeFileSync(join(round, 'a.json'), JSON.stringify(alternative));
  await markAsked(folder, 'sammlung', ['kopf']);
  const state = await startStateOf(folder, { pageId: 'sammlung' });
  assert.deepEqual(state.errors, []);
  const shown = state.sectionRounds.find((candidate) => candidate.section === 'kopf');

  return new JSDOM(shown.alternatives[0].section.html).window.document;
};

test('the preview of a header alternative on Sammlung marks Sammlung (r2, no attribute)', async () => {
  const document = await previewHtmlOf(
    'preview-text',
    kopfAlternative('<a href="#" class="link is-active">Start</a><a href="#" class="link">Sammlung</a>'),
  );
  assert.deepEqual(activeOf(document), ['Sammlung']);
});

test('the preview of a header alternative on Sammlung marks the data-page link', async () => {
  const document = await previewHtmlOf(
    'preview-attribute',
    kopfAlternative(
      '<a data-page="start" class="link is-active">Start</a><a data-page="sammlung" class="link">Filme</a>',
    ),
  );
  assert.deepEqual(activeOf(document), ['Filme']);
  assert.deepEqual(currentOf(document), ['Filme']);
});
