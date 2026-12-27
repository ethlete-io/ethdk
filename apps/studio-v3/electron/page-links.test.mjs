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
      [`${part}.html`]: html,
      [`${part}.component.ts`]: source,
    });
    assert.equal(openLinksLineOf(folder), isOpen ? `Links ohne Seite: ${part}.html.` : null);
  });
