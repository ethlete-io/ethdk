import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/zwei/content.html';
const filesOf = ({ html, source }) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/zwei/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite Seite' }),
  [PAGE]: html,
  'pages/zwei/content.css': 'body { background: white; }',
  'pages/zwei/content.component.ts': source,
  'pages/zwei/content.drawings.html': '<page data-drawing="Zustand auf" data-press="auf"></page>',
});

/** Each page replaces all the content of an element by itself; `later` says when. */
const PRODUCTS = {
  'shop, what the press opened': (later) => ({
    html: '<main data-section="regal" data-name="Regal"><h1>Titel</h1><button type="button" id="auf" (click)="auf()">Korb</button><div class="offen" [innerHTML]="text()"></div></main>',
    source: `import { signal } from '@angular/core';
export class Seite { private zahl = 0; public text = signal(''); public constructor() { console.info('mount'); }
public zeige() { this.text.set('<p>Stand ' + this.zahl++ + '</p>'); }
public auf() { this.zeige(); ${later} } }`,
  }),
  'club, what lies around the pressed button': (later) => ({
    html: '<main data-section="team" data-name="Team"><h1>Titel</h1><div #liste (click)="fenster.showModal()"></div><dialog #fenster class="offen"><p>Kim</p></dialog></main>',
    source: `import { ElementRef, viewChild } from '@angular/core';
export class Seite { private zahl = 0; public liste = viewChild.required<ElementRef<HTMLElement>>('liste'); public constructor() { console.info('mount'); }
public zeige() { this.liste().nativeElement.innerHTML = '<button id="auf">Stand ' + this.zahl++ + '</button>'; }
public ngAfterViewInit() { this.zeige(); ${later} } }`,
  }),
};
const LATER = {
  'once after a wait': 'setTimeout(() => this.zeige(), 500);',
  'again and again': 'setInterval(() => this.zeige(), 300);',
};

const countMounts = () => {
  const { info } = console;
  globalThis.mounts = 0;
  console.info = (...words) => (words[0] === 'mount' ? globalThis.mounts++ : info(...words));
};

for (const [name, productOf] of Object.entries(PRODUCTS))
  for (const [when, later] of Object.entries(LATER))
    test(`${name}: a state stands when its page replaces it ${when}`, { timeout: 120_000 }, async (t) => {
      const files = filesOf(productOf(later));
      const { page, product: dir, canvas, errors } = await openProduct(t, files);
      await waitFor(() => canvas().locator('[data-ready] h1').count(), 'the start page', 60_000);
      await canvas().evaluate(countMounts);
      const mounts = () => canvas().evaluate(() => globalThis.mounts);
      const states = () =>
        canvas().evaluate(() =>
          [...document.querySelectorAll('[data-frame-box*="drawing-"]')].map((box) =>
            [
              box.querySelector('[data-ready]') ? 'ready' : 'waits',
              box.querySelector('h1')?.textContent,
              box.querySelector('.offen > p')?.checkVisibility() ? 'open' : 'closed',
              /Stand \d+/u.exec(box.textContent)?.[0],
            ].join(),
          ),
        );
      const stand = async (wanted) => {
        let last = [];
        await waitFor(
          async () => {
            last = await states();

            return last.length === 2 && last.every((state) => state.startsWith(wanted));
          },
          wanted,
          20_000,
        ).catch(async () => assert.fail(`not ${wanted} after ${await mounts()} mounts: ${JSON.stringify(last)}`));
      };
      const isOnce = later.startsWith('setTimeout');
      await pageRowIn(page, 'Zweite Seite').first().click();
      for (const title of ['Titel', 'Neu']) {
        if (title === 'Neu') await writeFile(join(dir, PAGE), files[PAGE].replace('Titel', title));
        await stand(`ready,${title},open,Stand ${isOnce ? 1 : ''}`);
        await page.waitForTimeout(1000);
        const before = await mounts();
        await page.waitForTimeout(2000);
        assert.equal(await mounts(), before);
        await stand(`ready,${title},open,Stand ${isOnce ? 1 : ''}`);
        t.diagnostic(`${title}: ${before} mounts, ${JSON.stringify(await states())}`);
      }
      assert.deepEqual(errors, []);
    });
