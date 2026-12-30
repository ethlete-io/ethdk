import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { LEFT_OPEN, leftFilesOf, plain } from './fixtures/kept-pages.mjs';
import { isSamePicture, openProduct } from './fixtures/split-canvas.mjs';

const GROWS = `import { afterEveryRender, ElementRef, viewChild } from '@angular/core';
export class Seite {
  private readonly folge = viewChild.required<ElementRef<HTMLElement>>('folge');
  private readonly immer = afterEveryRender(() => this.folge().nativeElement.scrollBy(0, 1));
}`;
const COUNTS = `import { signal } from '@angular/core';
export class Seite { protected readonly zahl = signal(0); }`;

for (const [name, wrap] of Object.entries(LEFT_OPEN))
  test(`${name}: what another page draws does not go on in a page at rest`, { timeout: 200_000 }, async (t) => {
    const { page, canvas } = await openProduct(t, {
      ...leftFilesOf(wrap),
      ...plain('folge', 'Folge Seite', {
        html: wrap('<div #folge class="folge"><p>Lang</p></div>'),
        css: '.folge { height: 100px; overflow: auto; } .folge p { height: 90000px; }',
        source: GROWS,
      }),
      ...plain('zahl', 'Zahl Seite', {
        html: wrap('<button type="button" class="zahl" (click)="zahl.set(zahl() + 1)">{{ zahl() }}</button>'),
        source: COUNTS,
      }),
    });
    const on = (work, arg) => canvas().evaluate(work, arg);
    const go = async (row, sign) => {
      await pageRowIn(page, row).first().click();
      await waitFor(
        () => on((one) => document.querySelectorAll(`[data-frame-box] ${one}`).length === 2, sign),
        `${row} stands`,
        30_000,
      );
      await page.waitForTimeout(2000);
    };
    const places = () => on(() => [...document.querySelectorAll('[data-kept] .folge')].map((one) => one.scrollTop));

    await page.waitForTimeout(2000);
    await go('Folge Seite', '.folge');
    await go('Zahl Seite', '.zahl');
    const left = await places();
    assert.ok(left.length === 2 && left.every((all) => all > 0), `kept: ${left}`);
    for (const count of ['1', '2', '3']) {
      await on(() => document.querySelector('[data-frame-box] .zahl').click());
      await waitFor(
        () => on((text) => document.querySelector('[data-frame-box] .zahl').textContent.trim() === text, count),
        `the shown page draws ${count}`,
        10_000,
      );
    }
    assert.deepEqual(await places(), left);
  });

const FINDS = `import { afterNextRender, DOCUMENT, ElementRef, inject, viewChild } from '@angular/core';
export class Seite {
  private readonly dokument = inject(DOCUMENT);
  private readonly fund = viewChild.required<ElementRef<HTMLElement>>('fund');
  private readonly start = afterNextRender(() => this.suche('start'));
  protected suche(wann: string) {
    this.fund().nativeElement.dataset[wann] = this.dokument.getElementById('ziel')?.textContent ?? '';
  }
}`;
const SHARED_IDS = (id) => `<h3 id="ziel">${id}</h3><form id="formular"></form>
<label class="marke" for="haken">Haken</label><input id="haken" type="checkbox"><input id="feld" list="auswahl" form="formular" aria-labelledby="ziel">
<datalist id="auswahl"><option value="${id}"></option></datalist><button type="button" #fund class="fund" (click)="suche('klick')">Los</button>
<div class="rolle"><p>Lang</p></div>`;
const sharing = (id, name, wrap) =>
  plain(id, name, {
    html: wrap(SHARED_IDS(id)),
    css: '.rolle { height: 90px; overflow: auto; } .rolle p { height: 900px; animation: weg 3s infinite; } @keyframes weg { to { opacity: 0.5; } }',
    source: FINDS,
  });

for (const [name, wrap] of Object.entries(LEFT_OPEN))
  test(`${name}: an id that several pages use means the one of the page on screen`, { timeout: 200_000 }, async (t) => {
    const { page, canvas } = await openProduct(t, {
      ...leftFilesOf(wrap),
      ...sharing('eins', 'Eins Seite', wrap),
      ...sharing('zwei', 'Zwei Seite', wrap),
      ...sharing('drei', 'Drei Seite', wrap),
    });
    const on = (work, arg) => canvas().evaluate(work, arg);
    const go = async (id, row) => {
      await pageRowIn(page, row).first().click();
      await waitFor(
        () =>
          on((one) => {
            const boxes = [...document.querySelectorAll('[data-frame-box]')];

            return (
              boxes.length === 2 &&
              boxes.every((box) => box.querySelector('#ziel, [data-section="start"] h1')?.textContent === one)
            );
          }, id),
        `${row} stands`,
        30_000,
      );
      await page.waitForTimeout(1500);
    };
    const found = () =>
      on(() => {
        const box = document.querySelector('[data-frame-box]');
        const one = (selector) => box.querySelector(selector);
        const isOwn = (element) => !!element && box.contains(element);
        const before = one('#haken').checked;
        one('.fund').click();
        one('.marke').click();

        return {
          start: one('.fund').dataset.start,
          klick: one('.fund').dataset.klick,
          label: one('#haken').checked !== before,
          labelledby: isOwn(one('#feld').ariaLabelledByElements[0]),
          list: isOwn(one('#feld').list),
          form: isOwn(one('#feld').form),
        };
      });
    const own = (id) => ({ start: id, klick: id, label: true, labelledby: true, list: true, form: true });
    const leave = (id) =>
      on((key) => {
        const box = document.querySelector('[data-frame-box]');
        const [rolle, feld] = [box.querySelector('.rolle'), box.querySelector('#feld')];
        rolle.scrollTop = 123;
        feld.value = key;
        (globalThis.left ??= {})[key] = { rolle, feld, motion: rolle.firstChild.getAnimations()[0] };
      }, id);
    const returned = (id) =>
      on((key) => {
        const { rolle, feld, motion } = globalThis.left[key];

        return {
          isShown: !!rolle.closest('[data-frame-box]'),
          top: rolle.scrollTop,
          typed: feld.value,
          isSameMotion: !!motion && rolle.firstChild.getAnimations()[0] === motion,
        };
      }, id);

    await page.waitForTimeout(2000);
    const pages = [
      ['eins', 'Eins Seite'],
      ['zwei', 'Zwei Seite'],
      ['drei', 'Drei Seite'],
    ];
    const wrong = [];
    const check = (label, value, expected) => {
      if (JSON.stringify(value) !== JSON.stringify(expected)) wrong.push(`${label}: ${JSON.stringify(value)}`);
    };
    for (const [id, row] of pages) {
      await go('Start', 'Startseite');
      await go(id, row);
      check(`${id} first`, await found(), own(id));
      await leave(id);
    }
    for (const at of [1, 0, 2, 0, 1]) {
      const [id, row] = pages[at];
      await go(id, row);
      check(`${id} back`, await returned(id), { isShown: true, top: 123, typed: id, isSameMotion: true });
      check(`${id} again`, await found(), own(id));
    }
    assert.deepEqual(wrong, []);
  });

for (const [name, wrap] of Object.entries(LEFT_OPEN))
  test(
    `${name}: a page opened from another with the same ids finds its own as it starts`,
    { timeout: 200_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, {
        ...leftFilesOf(wrap),
        ...sharing('eins', 'Eins Seite', wrap),
        ...sharing('zwei', 'Zwei Seite', wrap),
        ...sharing('drei', 'Drei Seite', wrap),
      });
      const on = (work, arg) => canvas().evaluate(work, arg);
      await waitFor(
        () => on(() => document.querySelector('[data-frame-box] h1')?.textContent === 'Start'),
        'the start page stands',
        30_000,
      );
      await on(() => {
        const seen = (globalThis.seenPages = []);
        const look = () => {
          const box = document.querySelector('[data-frame-box]');
          const shown = (box?.querySelector('#ziel') ?? box?.querySelector('h1'))?.textContent ?? 'nothing';
          if (seen.at(-1) !== shown) seen.push(shown);
          requestAnimationFrame(look);
        };
        look();
      });
      const starts = [];
      for (const [id, row] of [
        ['eins', 'Eins Seite'],
        ['zwei', 'Zwei Seite'],
        ['drei', 'Drei Seite'],
      ]) {
        await pageRowIn(page, row).first().click();
        await waitFor(
          () => on((one) => document.querySelector('[data-frame-box] #ziel')?.textContent === one, id),
          `${row} stands`,
          30_000,
        );
        await page.waitForTimeout(1500);
        starts.push(await on(() => document.querySelector('[data-frame-box] .fund').dataset.start));
      }
      assert.deepEqual(starts, ['eins', 'zwei', 'drei']);
      assert.deepEqual(
        (await on(() => globalThis.seenPages)).slice(1),
        ['eins', 'zwei', 'drei'],
        'no blank frame between',
      );
    },
  );

for (const [name, wrap] of Object.entries(LEFT_OPEN))
  test(`${name}: no click acts on a page while the next one is prepared`, { timeout: 200_000 }, async (t) => {
    const acts = (id, title) =>
      plain(id, title, {
        html: wrap(
          `<button type="button" class="los" (click)="merke()">Los</button><p id="stand">${id}</p>${'<p>Zeile</p>'.repeat(2000)}`,
        ),
        css: '.los { display: block; width: 300px; height: 200px; }',
        source: `import { DOCUMENT, inject } from '@angular/core';
export class Seite {
  private readonly dokument = inject(DOCUMENT);
  protected merke() { this.dokument.getElementById('stand')?.append('+'); }
}`,
      });
    const { page, canvas } = await openProduct(t, {
      ...leftFilesOf(wrap),
      ...acts('eins', 'Eins Seite'),
      ...acts('zwei', 'Zwei Seite'),
    });
    const stands = (id) =>
      canvas().evaluate((one) => !!document.querySelector('[data-frame-box] #stand')?.textContent.startsWith(one), id);
    await page.waitForTimeout(2000);
    await pageRowIn(page, 'Eins Seite').first().click();
    await waitFor(() => stands('eins'), 'Eins Seite stands', 30_000);
    await page.waitForTimeout(1500);
    const { x, y, width, height } = await canvas().locator('[data-frame-box] .los').first().boundingBox();
    await canvas().evaluate(() => {
      const paint = globalThis.requestAnimationFrame;
      globalThis.isPreparing = () =>
        document.querySelectorAll('[data-frame-key]:not([data-frame-box], [data-kept]) #stand').length === 2;
      globalThis.isHeld = true;
      // The preparation ends after a few paints: held back, it lasts until the clicks are made.
      globalThis.requestAnimationFrame = (draw) =>
        paint(function next(time) {
          if (globalThis.isHeld && globalThis.isPreparing()) paint(next);
          else draw(time);
        });
    });
    const texts = async () =>
      (
        await canvas().evaluate(() => [...document.querySelectorAll('#stand')].map((one) => one.textContent))
      ).toSorted();
    const press = () => page.mouse.click(x + width / 2, y + height / 2);
    const isPreparing = async () => (await canvas().evaluate(() => globalThis.isPreparing())) && (await stands('eins'));
    await pageRowIn(page, 'Zwei Seite').first().click();
    await waitFor(isPreparing, 'both pages are mounted', 30_000);
    for (let count = 0; count < 3; count++) await press();
    assert.ok(await isPreparing(), 'clicked while both pages were mounted');
    assert.deepEqual(await texts(), ['eins', 'eins', 'zwei', 'zwei'], 'while both pages were mounted');
    await canvas().evaluate(() => (globalThis.isHeld = false));
    await waitFor(
      async () => {
        await press();

        return stands('zwei');
      },
      'Zwei Seite stands',
      30_000,
    );
    assert.deepEqual(await texts(), ['eins', 'eins', 'zwei', 'zwei']);
  });

const STATED = {
  shop: {
    html: '<main data-section="regal" data-name="Regal"><h1>Regal</h1><button type="button" class="ziel">Anfragen</button></main>',
    css: '.ziel { padding: 24px; background: rgb(200, 200, 200); } .ziel:hover { background: rgb(10, 120, 60); }',
    when: '.ziel:hover',
    look: 'rgb(10, 120, 60) none rgba(0, 0, 0, 0)',
  },
  club: {
    html: '<article data-section="tafel" data-name="Tafel"><ul><li class="zeile"><a href="#tafel" class="ziel">Dienstag</a></li></ul></article>',
    css: '.zeile { padding: 20px; background: rgb(240, 230, 200); } .zeile:focus-within { background: rgb(120, 40, 140); } .ziel:focus-visible { outline: 5px solid rgb(200, 90, 20); }',
    when: '.ziel:focus-visible',
    look: 'rgba(0, 0, 0, 0) solid rgb(120, 40, 140)',
  },
};

for (const [name, { html, css, when, look }] of Object.entries(STATED))
  test(
    `${name}: a drawing of a page shows the browser state it names from the first frame after a return`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, {
        'pages/start/page.html': html,
        'pages/start/page.css': css,
        'pages/start/page.component.ts': 'export class Seite {}',
        'pages/start/page.drawings.html': `<page data-drawing="Am Ziel" data-when="${when}"></page>`,
        ...plain('mitte', 'Mittlere Seite', {
          html: '<section data-section="mitte" data-name="Mitte"><p class="mitte">Mitte</p></section>',
        }),
      });
      const on = (work, arg) => canvas().evaluate(work, arg);
      const drawn = () => canvas().locator('[data-frame-box*="drawing-"]').first();
      const picture = async () => page.screenshot({ clip: await drawn().boundingBox() });
      /** The looks of the first 60 frames that show the drawing, each named once. */
      const looks = async () => {
        await on(() => {
          const seen = (globalThis.seenLooks = []);
          const next = () => {
            const shown = [...document.querySelectorAll('[data-frame-box*="drawing-"] .ziel')].find(
              (one) => !one.closest('[style*="opacity: 0"]'),
            );
            if (shown) {
              const { backgroundColor, outlineStyle } = getComputedStyle(shown);
              seen.push(`${backgroundColor} ${outlineStyle} ${getComputedStyle(shown.parentElement).backgroundColor}`);
            }
            if (seen.length < 60) requestAnimationFrame(next);
          };
          requestAnimationFrame(next);
        });
        await pageRowIn(page, 'Startseite').first().click();
        await waitFor(() => on(() => globalThis.seenLooks.length === 60), 'the drawing for 60 frames', 60_000);
        await page.waitForTimeout(1500);

        return [...new Set(await on(() => globalThis.seenLooks))];
      };

      await page.waitForTimeout(2000);
      await looks();
      const before = await picture();
      for (const turn of ['first', 'second']) {
        await pageRowIn(page, 'Mittlere Seite').first().click();
        await waitFor(() => on(() => !!document.querySelector('[data-frame-box] .mitte')), 'the middle page', 30_000);
        await page.waitForTimeout(1500);
        assert.deepEqual(await looks(), [look], `the ${turn} return`);
        assert.ok(isSamePicture(before, await picture()), `the picture after the ${turn} return`);
      }
    },
  );
