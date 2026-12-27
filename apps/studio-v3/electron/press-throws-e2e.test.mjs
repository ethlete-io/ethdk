import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const STATES = ['gut', 'malt', 'klickt', 'setzt'];

const START = {
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
};
const secondPage = (html, { source = 'export class Seite {}', heldIn }) => ({
  'pages/zwei/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite Seite' }),
  'pages/zwei/content.html': html,
  'pages/zwei/content.css': 'body { background: white; }',
  'pages/zwei/content.component.ts': source,
  'pages/zwei/content.drawings.html': STATES.map(
    (id) =>
      `<page data-drawing="Zustand ${id}" data-press="${id}">${id === 'setzt' ? `<section studio-element-${heldIn} [stand]="'leer'"></section>` : ''}</page>`,
  ).join('\n'),
});

/** `files(isBroken)`: what „malt“ opens throws while it draws, „klickt“ in the click itself, „setzt“ once what it opens has the value of the state. In the club the template of the page throws, in the store the class of an element on it. */
const PRODUCTS = {
  club: {
    broken: ['pages/zwei/content.html', 'pages/zwei/content.component.ts', 'elements/karte/karte.html'],
    files: (isBroken) => ({
      ...START,
      ...secondPage(
        `<section data-section="team" data-name="Team"><h1>Team</h1>
<button type="button" id="gut" (click)="offen.set('gut')">Plan</button>
<button type="button" id="malt" (click)="offen.set('malt')">Trainer</button>
<button type="button" id="klickt" (click)="lade()">Alle</button>
@if (offen() === 'gut') {<p data-opened="gut">Dienstag</p>}
@if (offen() === 'malt') {<p data-opened="malt">{{ ${isBroken ? '$any(team).trainer.name' : 'team.name'} }}</p>}
<button type="button" id="setzt" (click)="offen.set('setzt')">Karte</button>
@if (offen() === 'klickt') {<p data-opened="klickt">Alle Spieler</p>}</section>
@if (offen() === 'setzt') {<section studio-element-karte data-section="karte" data-name="Karte"></section>}`,
        {
          heldIn: 'karte',
          source: `import { signal } from '@angular/core';
export class Seite { public offen = signal(''); public team = { name: 'Kim' };
public lade() { ${isBroken ? "throw new Error('Kein Kader');" : "this.offen.set('klickt');"} } }`,
        },
      ),
      'elements/karte/karte.json': '{ "name": "Karte", "page": "zwei", "tag": "section" }',
      'elements/karte/karte.html': `<p data-opened="setzt">{{ stand() === 'leer' ? ${isBroken ? '$any(null).name' : "'Leer'"} : 'Voll' }}</p>`,
      'elements/karte/karte.css': ':host { display: block; }',
      'elements/karte/karte.component.ts': `import { signal } from '@angular/core';
export class Karte { public stand = signal('voll'); }`,
    }),
  },
  store: {
    broken: ['elements/tabelle/tabelle.component.ts', 'elements/lager/lager.component.ts'],
    files: (isBroken) => ({
      ...START,
      ...secondPage(
        `<main><section studio-element-tabelle data-section="tabelle" data-name="Tabelle"></section>
<button type="button" id="setzt" (click)="offen.set(true)">Lager</button>@if (offen()) {<section studio-element-lager data-section="lager" data-name="Lager"></section>}</main>`,
        {
          heldIn: 'lager',
          source: "import { signal } from '@angular/core';\nexport class Seite { public offen = signal(false); }",
        },
      ),
      'elements/lager/lager.json': '{ "name": "Lager", "page": "zwei", "tag": "section" }',
      'elements/lager/lager.html': '<b data-opened="setzt">{{ menge() }}</b>',
      'elements/lager/lager.css': ':host { display: block; }',
      'elements/lager/lager.component.ts': `import { signal } from '@angular/core';
export class Lager { public stand = signal('voll');
public menge() { if (this.stand() === 'voll') return 12; ${isBroken ? "throw new Error('Kein Bestand');" : 'return 0;'} } }`,
      'elements/tabelle/tabelle.json': '{ "name": "Tabelle", "page": "zwei", "tag": "section" }',
      'elements/tabelle/tabelle.html': `<table><tr><td>Schrauben</td></tr></table>
<button type="button" id="gut" (click)="mehr.set(true)">Mehr</button><button type="button" id="malt" (click)="summen.set(true)">Summe</button>
<button type="button" id="klickt" (click)="fenster.showModal(); buche()">Buchen</button><dialog #fenster><p data-opened="klickt">Gebucht</p></dialog>
@if (mehr()) {<p data-opened="gut">Dübel</p>} @if (summen()) {<p data-opened="malt">{{ summe() }}</p>}`,
      'elements/tabelle/tabelle.css': ':host { display: block; }',
      'elements/tabelle/tabelle.component.ts': `import { computed, signal } from '@angular/core';
export class Tabelle { public mehr = signal(false); public summen = signal(false);
public summe = computed(() => { ${isBroken ? "throw new Error('Keine Preise');" : "return '12 Euro';"} });
public buche() { ${isBroken ? "throw new Error('Kein Lager');" : ''} } }`,
    }),
  },
};

const idOf = (state, device) => `page${state === 'page' ? '' : `-drawing-zustand-${state}`}:${device}`;
const looksOf = (isBroken) =>
  Object.fromEntries(
    ['page', ...STATES].flatMap((state) =>
      ['desktop', 'phone'].map((device) => [
        idOf(state, device),
        isBroken && !['page', 'gut'].includes(state) ? 'error' : state,
      ]),
    ),
  );
const BROKEN = looksOf(true);
const WHOLE = looksOf(false);

const sorted = (looks) => JSON.stringify(Object.entries(looks).sort());

for (const [name, { files, broken }] of Object.entries(PRODUCTS))
  test(`${name}: a press that throws fails its own state only`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files(true));
    const { page, product, canvas, shot } = app;
    await waitFor(() => canvas().locator('[data-ready] h1').count(), 'the start page', 60_000);
    await canvas().evaluate(() => (globalThis.isFirstCanvas = true));
    const looks = () =>
      canvas().evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('[data-frame-box]')].map((box) => {
            const opened = [...box.querySelectorAll('[data-opened]')].filter((element) => element.checkVisibility());

            return [
              box.dataset.frameBox,
              !box.querySelector('[data-ready]')
                ? 'waits'
                : box.querySelector('[data-design-error]')
                  ? 'error'
                  : opened.map((element) => element.dataset.opened).join() || 'page',
            ];
          }),
        ),
      );
    const shows = async (wanted, what) => {
      let last = {};
      await waitFor(async () => sorted((last = await looks())) === sorted(wanted), what, 30_000).catch(() =>
        assert.fail(`${what}: ${JSON.stringify(last)}`),
      );
    };
    const write = async (isBroken) => {
      const now = files(isBroken);
      for (const path of broken) await writeFile(join(product, path), now[path]);
    };
    const stateRow = (state) =>
      page
        .locator('et-tree[aria-label="Seiten"] .et-tree-node-label')
        .filter({ hasText: `Zustand ${state}` })
        .first();

    await pageRowIn(page, 'Zweite Seite').first().click();
    await shows(BROKEN, 'the page and every state');
    for (const id of Object.keys(BROKEN))
      await page.locator(`[data-chip="${id}"]`).first().waitFor({ state: 'attached', timeout: 10_000 });
    await shot(`press-throws-${name}`);
    await write(false);
    await shows(WHOLE, 'repaired, every state is back');
    await write(true);
    await shows(BROKEN, 'pressed anew, only the broken states fail');
    await pageRowIn(page, 'Startseite').first().click();
    await waitFor(async () => !(idOf('gut', 'desktop') in (await looks())), 'the start page again');
    await stateRow('malt').click();
    await shows(BROKEN, 'opened through the row of a state');
    await write(false);
    await shows(WHOLE, 'repaired once more');
    assert.equal(await canvas().evaluate(() => globalThis.isFirstCanvas), true, 'no new canvas load');
  });
