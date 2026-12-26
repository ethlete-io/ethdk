import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const OPENERS = `<div class="reihe"><button et-button type="button" class="blatt" [etSheetTrigger]="blatt">Blatt</button>
<button et-button type="button" class="wandel" (click)="oeffnen()">Wandel</button></div>
<ng-template #blatt><p>Inhalt</p></ng-template>`;
const NOTE = `import { Component } from '@angular/core';
import { createOverlayOpener, defineOverlay, transformingFullScreenDialogToDialogOverlayStrategy } from '@ethlete/components';
@Component({ selector: 'app-hinweis', template: '<p>Gespeichert</p>' })
class Hinweis {}
`;
const FIELDS = `export class Seite {
  private hinweis = createOverlayOpener(defineOverlay({ component: Hinweis, strategies: transformingFullScreenDialogToDialogOverlayStrategy() }));
  protected oeffnen() { this.hinweis.open(); }
`;
const PRODUCTS = { shop: SHOP, club: CLUB };
const LAYOUTS = {
  blatt: { phone: 'bottom-sheet', desktop: 'right-sheet' },
  wandel: { phone: 'full-screen-dialog', desktop: 'dialog' },
};
/** Which page a screen of this width shows. */
const BETWEEN = { 740: 'phone', 767: 'phone', 768: 'desktop' };
const OTHER = { phone: 'desktop', desktop: 'phone' };

const pageOf = (files) => ({
  ...files,
  'pages/start/page.html': OPENERS + files['pages/start/page.html'],
  'pages/start/page.css': `${files['pages/start/page.css']} .reihe { padding: 90px 16px 16px; }`,
  'pages/start/page.component.ts':
    NOTE + files['pages/start/page.component.ts'].replace('export class Seite {', FIELDS),
});

const shownIn = (box) =>
  box.evaluate((node) => {
    const pane = node.querySelector('[class*="et-overlay--"]');
    const [inner, outer] = [pane, node].map((element) => element.getBoundingClientRect());
    const zoom = outer.width / node.offsetWidth;

    return {
      layout: /et-overlay--([a-z]+(?:-[a-z]+)*)(?![\w-])/u.exec(pane.className)[1],
      width: Math.round(inner.width / zoom),
      height: Math.round(inner.height / zoom),
      bottom: Math.round((outer.bottom - inner.bottom) / zoom) - node.clientTop,
      right: Math.round((outer.right - inner.right) / zoom) - node.clientLeft,
      screen: [node.clientWidth, node.clientHeight],
    };
  });

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: an overlay of the SDK in the prototype follows the width of the screen, also while it is open`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot, errors } = await openProduct(t, pageOf(files));
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .blatt').count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      const tested = { page, canvas: canvas() };
      const seen = {};
      const wanted = {};
      for (const [opener, layouts] of Object.entries(LAYOUTS))
        for (const device of ['phone', 'desktop']) {
          const box = await openPrototype(tested, device);
          await box.locator(`.${opener}`).click();
          const opened = box.locator('[class*="et-overlay--"]');
          await waitFor(() => opened.count(), `${opener} on the ${device}`, 10_000);
          await page.waitForTimeout(1000);
          for (const [when, at] of Object.entries({
            opened: device,
            'changed while open': OTHER[device],
            'changed back': device,
          })) {
            if (when !== 'opened') {
              await openPrototype(tested, at);
              await page.waitForTimeout(700);
            }
            const what = `${opener} ${device} ${when}`;
            const shown = await shownIn(box);
            t.diagnostic(`${what}: ${JSON.stringify(shown)}`);
            await shot(`${name}-${what}`.replaceAll(' ', '-'));
            seen[what] = shown.layout;
            wanted[what] = layouts[at];
          }
          await page.keyboard.press('Escape');
          await waitFor(async () => !(await opened.count()), `${opener} closes`, 10_000);
        }
      const box = await openPrototype(tested, 'phone');
      const width = page.locator('[data-screen-side="w"] input, input[data-screen-side="w"]');
      const pages = {};
      for (const [w, device] of Object.entries(BETWEEN)) {
        await width.fill(w);
        await width.press('Enter');
        await waitFor(async () => `${await box.evaluate((node) => node.clientWidth)}` === w, `${w} px wide`, 10_000);
        await page.waitForTimeout(700);
        await box.locator('.blatt').click();
        const opened = box.locator('[class*="et-overlay--"]');
        await waitFor(() => opened.count(), `the sheet at ${w} px`, 10_000);
        await page.waitForTimeout(1000);
        const what = `blatt at ${w} px`;
        const shown = await shownIn(box);
        t.diagnostic(`${what}: ${JSON.stringify(shown)}`);
        await shot(`${name}-${what}`.replaceAll(' ', '-'));
        seen[what] = shown.layout;
        wanted[what] = LAYOUTS.blatt[device];
        pages[w] = await box.evaluate((node) => getComputedStyle(node).getPropertyValue('--studio-device'));
        await page.keyboard.press('Escape');
        await waitFor(async () => !(await opened.count()), `the sheet at ${w} px closes`, 10_000);
      }
      await leavePrototype(tested);
      assert.deepEqual(seen, wanted);
      assert.deepEqual(pages, BETWEEN, 'the page and its overlays change to the desktop at the same width');
      assert.deepEqual(errors, []);
    },
  );
