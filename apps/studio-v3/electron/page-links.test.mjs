import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { openLinksLineOf, pagesLineOf } from './page-links.mjs';

const productOf = async (t, files) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-page-links-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const [path, value] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), typeof value === 'string' ? value : JSON.stringify(value));
  }

  return folder;
};
const START = { 'pages/start/page.json': { free: true, split: true } };
const TEAM = { 'pages/team/page.json': { free: true, split: true, name: 'Team' } };

test('names the picked pages with the wishes they meet, never one that only waits for a pick', async (t) => {
  assert.equal(pagesLineOf(await productOf(t, { 'start/brief.json': {} })), null);
  const folder = await productOf(t, {
    ...START,
    ...TEAM,
    'start/brief.json': {
      wishes: [
        { text: 'Leute finden', met: true },
        { text: 'Zeiten sehen', met: false },
      ],
    },
    'pages/team/layouts-round-1/a.json': { meets: ['Leute finden', 'Zeiten sehen'] },
    'pages/zeiten/layouts-round-1/a.json': { meets: ['Zeiten sehen'] },
  });
  assert.equal(pagesLineOf(folder), 'Seiten: start („Startseite“), team („Team“: Leute finden).');
});

for (const [what, html, source, isOpen] of [
  ['a bare link', '<a class="x" href="#">Mehr</a>', '', true],
  ['a link without an address', '<a (click)="go(a > b)">Mehr</a>', '', true],
  ['a button that names a page still to come', '<button et-button data-page="zeiten">Mehr</button>', '', true],
  ['a place that is nowhere', '<a href="#zeiten">Mehr</a>', '', true],
  ['an address from data that is nowhere', '<a [href]="e.ziel">Mehr</a>', "e = { ziel: '#zeiten' }", true],
  ['a link to a page', '<a href="#" data-page="team">Mehr</a>', '', false],
  ['a page from data', '<a href="#" [attr.data-page]="e.seite">Mehr</a>', '', false],
  ['a place on the page', '<a href="#unten">Mehr</a><p id="unten"></p>', '', false],
  ['an address from data that is a place', '<a [href]="e.ziel">x</a><p id="u"></p>', "e = ['#u', '#fff']", false],
  ['an address outside', '<a href="tel:+491234">Ruf an</a>', '', false],
  ['a comment', '<!-- <a href="#">Mehr</a> -->', '', false],
])
  test(`${what} is ${isOpen ? '' : 'not '}told as open`, async (t) => {
    const part = 'elements/kopf/kopf';
    const folder = await productOf(t, {
      ...START,
      ...TEAM,
      'pages/start/page.html': '<a data-page="team">Team</a>',
      [`${part}.html`]: html,
      [`${part}.component.ts`]: source,
    });
    assert.equal(openLinksLineOf(folder), isOpen ? `Links ohne Seite: ${part}.html.` : null);
  });

const page = (id, name, html) => ({
  [`pages/${id}/page.json`]: { free: true, split: true, name },
  [`pages/${id}/content.html`]: html,
});
/** A header of nested parts, one of them given its address, and a header whose links come from data. */
const SALON = {
  ...START,
  'pages/start/page.html':
    '<header studio-element-kopf data-section="kopf" data-shared></header><section studio-element-zeiten data-section="zeiten"></section>',
  'elements/kopf/kopf.html': '<nav><a href="#zeiten">Zeiten</a><i studio-component-punkt ziel="#preise"></i></nav>',
  'components/punkt/punkt.html': '<a [href]="ziel()">Preise</a>',
  'components/punkt/punkt.component.ts': 'export class Punkt { ziel = input.required<string>(); }',
  'elements/zeiten/zeiten.html': '<p id="zeiten">Ab 9</p><p id="preise">Ab 20 Euro</p>',
  ...page('kurse', 'Kurse', '<section data-section="k"><p id="preise">Ab 90 Euro</p></section>'),
};
const DEPOT = {
  ...START,
  'pages/start/page.html':
    '<aside studio-element-leiste data-section="leiste" data-shared></aside><section data-section="offen"><p id="offen">Offen</p></section>',
  'elements/leiste/leiste.html': '@for (z of wege(); track z.wort) {<a [href]="z.ort">{{ z.wort }}</a>}',
  'elements/leiste/leiste.component.ts': "export class Leiste { wege = injectStudioRows('wege'); }",
  'data/wege.json': { rows: [{ ort: '#offen' }, { ort: '#lager' }] },
  ...page('lager', 'Lager', '<p>Regal 4</p>'),
  ...page('archiv', 'Archiv', '<a href="#archiv">Archiv</a>'),
};

for (const [name, files, line] of [
  [
    'salon',
    SALON,
    'Links zu einem Ort, den die Seite nicht hat: elements/kopf/kopf.html (#zeiten auf kurse). Seiten, zu denen kein Link führt: kurse („Kurse“).',
  ],
  [
    'depot',
    DEPOT,
    'Links zu einem Ort, den die Seite nicht hat: elements/leiste/leiste.html (#offen auf archiv, lager). Seiten, zu denen kein Link führt: archiv („Archiv“).',
  ],
])
  test(`${name}: names a link whose place its page lacks and a page no other page links to`, async (t) => {
    assert.equal(openLinksLineOf(await productOf(t, files)), line);
  });

test('a link that carries the page of its place, and a page linked from data, are not named', async (t) => {
  const salon = await productOf(t, {
    ...SALON,
    'elements/kopf/kopf.html': '<a href="#zeiten" data-page="start">Zeiten</a><a href="/kurse#preise">Kurse</a>',
  });
  assert.equal(openLinksLineOf(salon), null);
  const depot = await productOf(t, {
    ...DEPOT,
    'elements/leiste/leiste.html':
      '@for (z of wege(); track z.ort) {<a [href]="z.ort" [attr.data-page]="z.seite">x</a>}',
    'data/wege.json': { rows: [{ ort: '#offen', seite: 'start' }, { seite: 'lager' }, { seite: 'archiv' }] },
  });
  assert.equal(openLinksLineOf(depot), null);
});
