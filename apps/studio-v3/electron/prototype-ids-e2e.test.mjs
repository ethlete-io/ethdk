import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const SOURCE = `import { DOCUMENT, inject } from '@angular/core';
export class Seite {
  private readonly dokument = inject(DOCUMENT);
  private readonly uhr = setInterval(() => this.zaehle('uhr'), 200);
  public ngOnDestroy() { clearInterval(this.uhr); }
  public ngAfterViewInit() {
    this.dokument.getElementById('beginn')?.append('+');
  }
  protected nachId() { this.dokument.getElementById('stand')?.append('i'); }
  protected nachWahl() { this.dokument.querySelector('#stand')?.append('w'); }
  protected zaehle(id: string) {
    const found = this.dokument.getElementById(id);
    if (found) found.textContent = String(Number(found.textContent) + 1);
  }
}`;
const partsOf = (to) => `<div (document:click)="zaehle('klicks')">
<button type="button" class="nach-id" (click)="nachId()">Nach ID</button>
<button type="button" class="nach-wahl" (click)="nachWahl()">Nach Wahl</button>
<label class="marke" for="haken">Haken</label><input id="haken" type="checkbox"><input id="feld">
<p id="stand">0</p><p id="beginn">0</p><p id="klicks">0</p><p id="uhr">0</p><a class="weiter" href="${to}">Weiter</a>
<div class="rolle"><p>Lang</p></div></div>`;
const CSS =
  '.nach-id, .nach-wahl, .marke, .weiter { display: block; height: 40px; width: 200px; } .rolle { height: 90px; overflow: auto; } .rolle p { height: 900px; }';
const PRODUCTS = {
  shop: (id, inner) => `<main data-section="regal" data-name="Regal"><h1>${id}</h1>${inner}</main>`,
  club: (id, inner) => `<article data-section="tafel" data-name="Tafel">${inner}<h1>${id}</h1></article>`,
};
const pageOf = (wrap, { id, name, to }) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, split: true, name }),
  [`pages/${id}/content.html`]: wrap(id, partsOf(to)),
  [`pages/${id}/content.css`]: CSS,
  [`pages/${id}/content.component.ts`]: SOURCE,
});

for (const [name, wrap] of Object.entries(PRODUCTS))
  test(`${name}: a script in the prototype finds what the person sees`, { timeout: 200_000 }, async (t) => {
    const { page, canvas, errors } = await openProduct(t, {
      'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
      'pages/start/page.css': 'body { background: white; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...pageOf(wrap, { id: 'eins', name: 'Eins Seite', to: 'zwei' }),
      ...pageOf(wrap, { id: 'zwei', name: 'Zwei Seite', to: 'eins' }),
    });
    const on = (work, arg) => canvas().evaluate(work, arg);
    const screen = canvas().locator('[data-screen]');
    const button = page.getByRole('button', { name: 'Prototyp', exact: true });
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return [view.scale(), view.tx(), view.ty()];
      });
    const framesOf = () =>
      on(() =>
        [...document.querySelectorAll('[data-frame-box]:not([data-screen])')].map((box) => ({
          id: box.dataset.frameBox,
          texts: ['stand', 'beginn', 'klicks', 'uhr'].map((id) => box.querySelector(`#${id}`)?.textContent),
          isChecked: box.querySelector('#haken').checked,
          typed: box.querySelector('#feld').value,
          top: box.querySelector('.rolle').scrollTop,
          isSame: box === globalThis.boxes?.[box.dataset.frameBox],
        })),
      );
    const screenOf = () =>
      screen.evaluate((box) => ({
        page: box.querySelector('h1').textContent,
        texts: ['stand', 'beginn', 'klicks'].map((id) => box.querySelector(`#${id}`).textContent),
        isChecked: box.querySelector('#haken').checked,
      }));
    const clockOf = () => screen.locator('#uhr').evaluate((one) => [performance.now(), Number(one.textContent)]);

    await page.waitForTimeout(2000);
    await pageRowIn(page, 'Eins Seite').first().click();
    await waitFor(
      () => on(() => document.querySelector('[data-frame-box] h1')?.textContent === 'eins'),
      'eins',
      30_000,
    );
    await canvasFitted(page);
    await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).zoomBy(1.3));
    await page.waitForTimeout(1500);
    await on(() => {
      globalThis.boxes = {};
      for (const box of document.querySelectorAll('[data-frame-box]')) {
        globalThis.boxes[box.dataset.frameBox] = box;
        box.querySelector('#feld').value = `getippt ${box.dataset.frameBox}`;
        box.querySelector('.rolle').scrollTop = 123;
      }
    });
    const [frames, view] = [await framesOf(), await viewOf()];
    assert.equal(frames.length, 2);
    assert.ok(frames.every(({ top, isSame }) => top === 123 && isSame));

    await button.click();
    await waitFor(() => screen.locator('.nach-id').isVisible(), 'the screen', 20_000);
    await page.waitForTimeout(500);
    const wrong = [];
    const check = (label, value, expected) => {
      if (JSON.stringify(value) !== JSON.stringify(expected)) wrong.push(`${label}: ${JSON.stringify(value)}`);
    };
    for (const at of ['eins', 'zwei']) {
      check(`${at} at its start`, await screenOf(), { page: at, texts: ['0', '0+', '0'], isChecked: false });
      for (const part of ['.nach-id', '.nach-wahl', '.marke']) await screen.locator(part).click();
      const { texts, isChecked } = await screenOf();
      check(`${at} after the clicks`, [texts[0], isChecked], ['0iw', true]);
      // The browser clicks the field of a label too, so three clicks are four.
      check(`${at} counts each click once`, texts[2], '4');
      const [from, before] = await clockOf();
      await page.waitForTimeout(2000);
      const [to, after] = await clockOf();
      const beats = (to - from) / 200;
      check(`${at} runs one clock, ${after - before} of ${beats}`, after > before && after - before <= beats + 2, true);
      check(`the canvas while ${at} is used`, await framesOf(), frames);
      if (at === 'zwei') break;
      await screen.locator('.weiter').click();
      await waitFor(async () => (await screenOf()).page === 'zwei', 'the next page', 10_000);
      await page.waitForTimeout(500);
    }

    await button.click();
    await waitFor(async () => !(await screen.count()), 'the canvas is back', 5000);
    await page.waitForTimeout(500);
    check('the canvas after it', await framesOf(), frames);
    check('zoom and place', await viewOf(), view);
    assert.deepEqual(wrong, []);
    assert.deepEqual(errors, []);
  });
