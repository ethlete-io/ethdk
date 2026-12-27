import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const SIDES = {
  rechts: { css: 'inset: 0 0 0 auto; width: 320px;', out: '100% 0', sheet: 'rightSheetOverlayStrategy' },
  links: { css: 'inset: 0 auto 0 0; width: 320px;', out: '-100% 0', sheet: 'leftSheetOverlayStrategy' },
  oben: { css: 'inset: 0 0 auto 0; height: 320px;', out: '0 -100%', sheet: 'topSheetOverlayStrategy' },
  unten: { css: 'inset: auto 0 0 0; height: 320px;', out: '0 100%', sheet: 'bottomSheetOverlayStrategy' },
};
const KINDS = ['dialog', 'panel', 'sheet'];
const PRODUCTS = { shop: SHOP, club: CLUB };
const FAR_DOWN = 1500;

const HTML = `<div class="reihe">${Object.keys(SIDES)
  .map(
    (side) => `<button type="button" id="dialog-${side}" (click)="d_${side}.showModal()">Dialog ${side}</button>
<button type="button" id="panel-${side}" (click)="p_${side}.classList.add('auf'); f_${side}.focus()">Feld ${side}</button>
<button type="button" id="sheet-${side}" (click)="blatt('${side}')">Blatt ${side}</button>
<dialog #d_${side} class="rand ${side}"><p>Auswahl</p><button type="button" class="ende" (click)="d_${side}.close()">Fertig</button></dialog>
<div #p_${side} class="rand fest ${side}"><p>Auswahl</p><button #f_${side} type="button" class="ende" (click)="p_${side}.classList.remove('auf')">Fertig</button></div>`,
  )
  .join('\n')}</div>`;
const BELOW = '<div class="lang"><button type="button" id="tief">Tief unten</button></div>';
const CSS = `.reihe { padding: 90px 16px 16px; }
.lang { padding: ${FAR_DOWN}px 16px 600px; }
.rand { position: fixed; box-sizing: border-box; margin: 0; max-width: none; max-height: none; border: 0; padding: 24px; background: rgb(255, 220, 120); }
.rand .ende { float: right; }
.fest { z-index: 9; transition: translate 400ms linear; }
.fest.auf { translate: none !important; }
${Object.entries(SIDES)
  .map(
    ([side, { css, out }]) => `.${side} { ${css} } .fest.${side} { translate: ${out}; }
dialog.${side}[open] { animation: von-${side} 400ms linear; }
@keyframes von-${side} { from { translate: ${out}; } }`,
  )
  .join('\n')}`;
const SHEETS = Object.values(SIDES).map(({ sheet }) => sheet);
const SOURCE = `import { Component } from '@angular/core';
import { createOverlayOpener, defineOverlay, ${SHEETS.join(', ')} } from '@ethlete/components';
@Component({ selector: 'app-blatt', template: '<p>Auswahl</p><button type="button">Fertig</button>' })
class Blatt {}
`;
const FIELDS = `export class Seite {
  private blaetter: Record<string, { open(): unknown }> = { ${Object.entries(SIDES)
    .map(
      ([side, { sheet }]) =>
        `${side}: createOverlayOpener(defineOverlay({ component: Blatt, strategies: ${sheet}() }))`,
    )
    .join(', ')} };
  protected blatt(side: string) { this.blaetter[side]?.open(); }
`;

const withPanels = (files) => ({
  ...files,
  'pages/start/page.html': HTML + files['pages/start/page.html'] + BELOW,
  'pages/start/page.css': `${files['pages/start/page.css']} ${CSS}`,
  'pages/start/page.component.ts':
    SOURCE + files['pages/start/page.component.ts'].replace('export class Seite {', FIELDS),
});

/** Presses `id` and notes in every drawn frame how far the page and everything around it stands from where it stood. */
const movesWhile = (box, id) =>
  box.evaluate(async (node, opener) => {
    const host = node.querySelector('[data-design-host]');
    const around = [];
    for (let at = host; at; at = at.parentElement ?? at.ownerDocument.defaultView.frameElement) around.push(at);
    const nameOf = (at) =>
      at === node ? 'screen' : at.hasAttribute('data-frame-scroll') ? 'page scroller' : at.localName;
    const placeNow = () => {
      const { left, top } = host.getBoundingClientRect();

      return [['page', left, top], ...around.map((at) => [nameOf(at), at.scrollLeft, at.scrollTop])];
    };
    const before = placeNow();
    const farthest = {};
    let frames = 0;
    node.querySelector(`#${opener}`).click();
    const end = performance.now() + 700;
    while (performance.now() < end) {
      placeNow().forEach(([name, x, y], index) => {
        const moved = [x - before[index][1], y - before[index][2]].map(Math.round);
        if (moved.some((value) => Math.abs(value) > Math.abs(farthest[name] ?? 0)))
          farthest[name] = moved.reduce((one, other) => (Math.abs(one) > Math.abs(other) ? one : other));
      });
      frames += 1;
      await new Promise((done) => requestAnimationFrame(done));
    }

    return { farthest, frames, isFocused: node.contains(document.activeElement) };
  }, id);

for (const [name, files] of Object.entries(PRODUCTS))
  test(
    `${name}: what slides into the prototype from any side takes the focus and never moves the page, nor on the canvas`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, shot, errors } = await openProduct(t, withPanels(files));
      await waitFor(
        () => canvas().locator('[data-frame-box="page:desktop"] #dialog-rechts').count(),
        'the page',
        60_000,
      ).catch((error) => {
        throw new Error([error.message, ...errors].join('\n'));
      });
      await page.waitForTimeout(2000);
      const tested = { page, canvas: canvas() };
      const moved = {};
      for (const device of BOTH) {
        const box = tested.canvas.locator(`[data-frame-box="page:${device}"]`);
        for (const side of Object.keys(SIDES)) {
          const { farthest, frames } = await movesWhile(box, `dialog-${side}`);
          const what = `canvas ${device} dialog ${side}`;
          if (Object.keys(farthest).length) moved[what] = farthest;
          assert.ok(frames > 15, `${what}: ${frames} frames seen`);
          await box.locator(`.${side}[open] .ende`).evaluate((button) => button.click());
          await page.waitForTimeout(450);
        }
      }
      for (const device of BOTH) {
        const box = await openPrototype(tested, device);
        const scroller = box.locator('[data-frame-scroll]');
        for (const [at, top] of Object.entries({ top: 0, scrolled: 120 }))
          for (const kind of KINDS)
            for (const side of Object.keys(SIDES)) {
              await scroller.evaluate((form, offset) => (form.scrollTop = offset), top);
              await page.waitForTimeout(100);
              const { farthest, frames, isFocused } = await movesWhile(box, `${kind}-${side}`);
              const what = `${device} ${at} ${kind} ${side}`;
              if (Object.keys(farthest).length) moved[what] = farthest;
              assert.ok(frames > 15, `${what}: ${frames} frames seen`);
              assert.ok(isFocused, `${what}: the focus is on the screen`);
              if (kind === 'sheet') {
                await page.keyboard.press('Escape');
                await waitFor(async () => !(await box.locator('[class*="et-overlay--"]').count()), `${what} closes`);
              } else await box.locator(`.${side}${kind === 'dialog' ? '[open]' : '.auf'} .ende`).click();
              await page.waitForTimeout(450);
            }
        await shot(`${name}-${device}-slide`);
        await scroller.evaluate((form) => (form.scrollTop = 0));
        await box.locator('#tief').evaluate((button) => button.focus());
        const reached = await scroller.evaluate((form) => form.scrollTop);
        assert.ok(reached > 500, `${device}: the focus further down still scrolls the page, by ${reached}`);
      }
      await leavePrototype(tested);
      t.diagnostic(JSON.stringify(moved));
      assert.deepEqual(moved, {});
      assert.deepEqual(errors, []);
    },
  );
