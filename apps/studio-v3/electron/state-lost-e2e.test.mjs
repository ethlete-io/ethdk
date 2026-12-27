import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/zwei/content.html';
const filesOf = ({ html, source = 'export class Seite {}', states, ...files }) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/zwei/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite Seite' }),
  [PAGE]: html,
  'pages/zwei/content.css': 'body { background: white; } dialog { transition: opacity 300ms; }',
  'pages/zwei/content.component.ts': source,
  'pages/zwei/content.drawings.html': states
    .map((id) => `<page data-drawing="Zustand ${id}" data-press="${id}"></page>`)
    .join('\n'),
  ...files,
});
const element = (id, html, source) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'zwei', tag: 'section' }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: ':host { display: block; }',
  [`elements/${id}/${id}.component.ts`]: source,
});

/** `changed`: the file the agent writes while a state opens; `Stand` in it becomes `Neu`. */
const PRODUCTS = {
  'shop, a dialog of the page': {
    changed: PAGE,
    states: ['kasse'],
    html: `<main data-section="regal" data-name="Regal"><h1>Stand</h1>
<button type="button" id="kasse" (click)="fenster.showModal()">Kasse</button><dialog #fenster><p data-opened>Danke</p></dialog></main>`,
  },
  'club, a menu and a drawn part of an element': {
    changed: PAGE,
    states: ['menue', 'mehr'],
    html: '<h1>Stand</h1><section studio-element-team data-section="team" data-name="Team"></section>',
    ...element(
      'team',
      `<button type="button" id="menue" (click)="liste.showPopover()">Menü</button><ul #liste popover="manual"><li data-opened>Kim</li></ul>
<button type="button" id="mehr" (click)="offen.set(true)">Mehr</button>@if (offen()) {<p data-opened>Dienstag</p>}`,
      "import { signal } from '@angular/core';\nexport class Team { public offen = signal(false); }",
    ),
  },
  'tool, a dialog in an element the page opens': {
    changed: 'elements/lager/lager.html',
    states: ['zeig'],
    html: '<main><button type="button" id="zeig" (click)="lager.zeige()">Lager</button><section #lager studio-element-lager data-section="lager" data-name="Lager"></section></main>',
    ...element(
      'lager',
      '<h2>Stand</h2><dialog #fenster><p data-opened>12</p></dialog>',
      `import { ElementRef, viewChild } from '@angular/core';
export class Lager { public fenster = viewChild.required<ElementRef<HTMLDialogElement>>('fenster');
public zeige() { this.fenster().nativeElement.showModal(); } }`,
    ),
  },
};

/** From the moment a state has opened, no frame of the browser runs until the changed text stands in it, so its press cannot end before. */
const holdOpening = () => {
  const { requestAnimationFrame: request } = globalThis;
  const waiting = [];
  let held = null;
  globalThis.openings = [];
  globalThis.requestAnimationFrame = (callback) => (held ? waiting.push(callback) : request(callback));
  const look = () => {
    if (!held) {
      const opened = [...document.querySelectorAll('[data-opened]')].find((shown) => shown.checkVisibility());
      held = opened?.closest('[data-frame-key]') ?? null;
      if (held) globalThis.openings.push('open');

      return;
    }
    if (!held.textContent.includes('Neu')) return;
    globalThis.openings.push(held.querySelector('[data-opened]')?.checkVisibility() ? 'changed' : 'changed, closed');
    observer.disconnect();
    globalThis.requestAnimationFrame = request;
    waiting.forEach((callback) => request(callback));
  };
  const observer = new MutationObserver(look);
  observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
};

for (const [name, { changed, ...product }] of Object.entries(PRODUCTS))
  for (const isOpening of [true, false])
    test(
      `${name}: stays open when its file changes ${isOpening ? 'while it opens' : 'after it opened'}`,
      {
        timeout: 120_000,
      },
      async (t) => {
        const files = filesOf(product);
        const { page, product: dir, canvas, shot, errors } = await openProduct(t, files);
        await waitFor(() => canvas().locator('[data-ready] h1').count(), 'the start page', 60_000);
        const looks = () =>
          canvas().evaluate(() =>
            Object.fromEntries(
              [...document.querySelectorAll('[data-frame-box*="drawing-"]')].map((box) => [
                box.dataset.frameBox,
                [
                  box.querySelector('[data-ready]') ? 'ready' : 'waits',
                  box.textContent.includes('Neu') ? 'new' : 'old',
                  [...box.querySelectorAll('[data-opened]')].some((shown) => shown.checkVisibility())
                    ? 'open'
                    : 'closed',
                ].join(),
              ]),
            ),
          );
        const every = async (wanted) => {
          let last = {};
          await waitFor(
            async () => {
              last = await looks();
              const all = Object.values(last);

              return all.length === product.states.length * 2 && all.every((look) => look === wanted);
            },
            wanted,
            20_000,
          ).catch(() => assert.fail(`not every state is ${wanted}: ${JSON.stringify(last)}`));
        };
        const openings = () => canvas().evaluate(() => globalThis.openings);
        if (isOpening) await canvas().evaluate(holdOpening);
        await pageRowIn(page, 'Zweite Seite').first().click();
        if (isOpening) await waitFor(async () => (await openings()).length, 'a state that opens', 30_000);
        else await every('ready,old,open');
        await writeFile(join(dir, changed), files[changed].replace('Stand', 'Neu'));
        if (isOpening) {
          await waitFor(async () => (await openings()).length === 2, 'the change while it opens', 30_000);
          t.diagnostic(JSON.stringify(await openings()));
        }
        await every('ready,new,open');
        await page.waitForTimeout(1000);
        await every('ready,new,open');
        await shot(`state-lost-${product.states[0]}-${isOpening}`);
        assert.deepEqual(errors, []);
      },
    );
