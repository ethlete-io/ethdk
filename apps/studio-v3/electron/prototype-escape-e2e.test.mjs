import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const OPENERS = `<div class="reihe"><button type="button" class="nativ" (click)="fenster.showModal()">Nativ</button>
<button et-button type="button" class="blatt" [etSheetTrigger]="blatt">Blatt</button>
<button et-button type="button" class="hinweis" (click)="oeffnen()">Hinweis</button>
<button type="button" class="eigen" (click)="offen.set(true)">Eigen</button></div>
<dialog #fenster><p class="inhalt">Nativ</p></dialog>
<ng-template #blatt><p class="inhalt">Blatt</p></ng-template>
@if (offen()) {<p class="inhalt" (document:keydown.escape)="offen.set(false)">Eigen</p>}`;
const NOTE = `import { Component, signal } from '@angular/core';
import { createOverlayOpener, defineOverlay, dialogOverlayStrategy } from '@ethlete/components';
@Component({ selector: 'app-hinweis', template: '<p class="inhalt">Hinweis</p>' })
class Hinweis {}
`;
const FIELDS = `export class Seite {
  protected offen = signal(false);
  private hinweis = createOverlayOpener(defineOverlay({ component: Hinweis, strategies: dialogOverlayStrategy() }));
  protected oeffnen() { this.hinweis.open(); }
`;
const PRODUCTS = { shop: SHOP, club: CLUB };
const OPENED_BY = ['nativ', 'blatt', 'hinweis', 'eigen'];
const GAPS = [0, 10, 60];

const pageOf = (files) => ({
  ...files,
  'pages/start/page.html': OPENERS + files['pages/start/page.html'],
  'pages/start/page.css': `${files['pages/start/page.css']} .reihe { padding: 90px 16px 16px; }`,
  'pages/start/page.component.ts':
    NOTE + files['pages/start/page.component.ts'].replace('export class Seite {', FIELDS),
});

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: Escape closes what is open in the prototype, the next one leaves it, however fast it follows`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, errors } = await openProduct(t, pageOf(files));
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .blatt').count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      const seen = {};
      const wanted = {};
      for (const opener of OPENED_BY) {
        const screen = await openPrototype({ page, canvas: canvas() });
        const opened = screen.locator('.inhalt').filter({ visible: true });
        const open = async () => {
          await screen.locator(`.${opener}`).click();
          await waitFor(() => opened.count(), `${opener} opens`, 10_000);
          await page.waitForTimeout(700);
        };
        await open();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(1000);
        seen[opener] = [await screen.count(), await opened.count()];
        wanted[opener] = [1, 0];
        for (const gap of GAPS) {
          await openPrototype({ page, canvas: canvas() });
          await open();
          await page.keyboard.press('Escape');
          await page.waitForTimeout(gap);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(1000);
          const what = `${opener}, the next Escape after ${gap} ms`;
          seen[what] = [await screen.count(), await opened.count()];
          wanted[what] = [0, 0];
        }
      }
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
