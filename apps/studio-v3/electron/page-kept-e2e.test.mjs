import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, pageRowIn } from './fixtures/explorer-rows.mjs';
import { chooseProduct, element, isSamePicture, openProduct } from './fixtures/split-canvas.mjs';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { startStateOf } from './product-state.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';

const PRODUCTS = {
  shop: {
    wrap: (inner) =>
      `<main data-section="regal" data-name="Regal"><h1 id="wort">Alt</h1><div id="rolle" style="height: 200px; overflow: auto"><div style="height: 2000px">Lang</div></div>${inner}<button type="button" id="mehr" (click)="offen.set(true)">Mehr</button>@if (offen()) {<p style="height: 700px">Alles</p>}</main>`,
    css: 'body { background: rgb(18, 18, 24); color: white; }',
    part: 'fach',
  },
  club: {
    wrap: (inner) =>
      `<article data-section="tafel" data-name="Tafel">${inner}<ul id="rolle" style="height: 120px; overflow-y: scroll"><li style="height: 900px">Termine</li></ul><h2 id="wort">Alt</h2><button type="button" id="mehr" (click)="offen.set(true)">Mehr</button>@if (offen()) {<p style="height: 300px">Text</p>}</article>`,
    css: 'body { background: white; }',
    part: 'aushang',
  },
};

const RUNS = `import { ElementRef, signal, viewChild } from '@angular/core';
let zaehler = 0;
export class Seite {
  protected readonly offen = signal(false);
  protected readonly nummer = ++zaehler;
  private readonly liste = viewChild.required<ElementRef<HTMLElement>>('liste');
  public constructor() {
    addEventListener('eigenes', () => {
      this.merke('fenster');
      setTimeout(() => this.merke('uhr'), 1);
      requestAnimationFrame(() => this.merke('bild'));
    });
  }
  protected merke(name: string) {
    this.liste().nativeElement.textContent += name + ' ';
  }
}`;
const TOLD =
  '<div (document:keydown)="merke(\'taste\')" (window:pointermove)="merke(\'zeiger\')"><output id="liste" #liste></output><i id="nummer">{{ nummer }}</i><em id="posten">{{ posten().length }}</em><b id="ton" style="color: var(--accent)">Ton</b><video id="film" src="assets/clip.webm" width="60" muted loop autoplay playsinline (timeupdate)="merke(\'film\')"></video></div>';
const rowsOf = (count) =>
  JSON.stringify({
    name: 'Posten',
    fields: { titel: 'Titel' },
    rows: Array.from({ length: count }, (_, at) => ({ titel: `Posten ${at + 1}` })),
  });
const PALETTE = { background: '#12161d', surface: '#1c222c', text: '#eef1f6', primary: '#5b9be6', accent: '#e6a15b' };
const plain = (id, name, { html, css = '', source = 'export class Seite {}', drawings = '' }) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, split: true, name }),
  [`pages/${id}/content.html`]: html,
  [`pages/${id}/content.css`]: css,
  [`pages/${id}/content.component.ts`]: source,
  ...(drawings && { [`pages/${id}/content.drawings.html`]: drawings }),
});
const picture = (color) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="6000" height="4500"><rect width="9" height="9" fill="${color}"/></svg>`)}`;

const filesOf = ({ wrap, css, part }) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  'data/posten.json': rowsOf(3),
  'assets/clip.webm': readFileSync(join(import.meta.dirname, 'fixtures/clip.webm')),
  ...plain('mehr', 'Zweite Seite', {
    html: wrap(`<div studio-element-${part}></div>${TOLD}`),
    css,
    source: RUNS,
    drawings: '<page data-drawing="Zustand mehr" data-press="mehr"></page>',
  }),
  ...element(part, {
    name: 'Teil',
    tag: 'div',
    page: 'mehr',
    html: '<b id="teil">Teil alt</b>',
    css: ':host { display: block; }',
  }),
  ...plain('wurf', 'Kaputte Seite', {
    html: '<main data-section="wurf" data-name="Wurf">{{ wert() }}</main>',
    source: "export class Seite { public wert(): string { throw new Error('kaputt'); } }",
  }),
  ...Object.assign(
    {},
    ...['red', 'green', 'blue'].map((color) =>
      plain(`bild-${color}`, `Bild ${color}`, {
        html: `<main data-section="bild" data-name="Bild"><img alt="" width="60" src="${picture(color)}"></main>`,
      }),
    ),
  ),
});

const withSecondProduct = async (design) => {
  const other = join(design, 'produkt-b');
  await cp(join(design, 'produkt-a'), other, { recursive: true });
  await writeFile(join(other, 'product.json'), JSON.stringify({ name: 'Produkt B' }));
  const html = join(other, 'pages/mehr/content.html');
  await writeFile(html, (await readFile(html, 'utf8')).replace('Alt<', 'Fremd<'));
  const config = JSON.parse(await readFile(join(design, 'config.json'), 'utf8'));
  config.products['produkt-b'] = config.products['produkt-a'];
  await writeFile(join(design, 'config.json'), JSON.stringify(config));
};

for (const [name, product] of Object.entries(PRODUCTS))
  test(
    `${name}: a page visited before comes back as it was left, and rests meanwhile`,
    { timeout: 400_000 },
    async (t) => {
      const opened = await openProduct(t, filesOf(product), { prepare: withSecondProduct });
      const { page, canvas } = opened;
      const on = (work, arg) => canvas().evaluate(work, arg);
      const keptKeys = () =>
        on(() => [
          ...new Set([...document.querySelectorAll('[data-kept]')].map((box) => box.dataset.frameKey.split('|')[0])),
        ]);
      const isKept = async (id) => (await keptKeys()).some((key) => key.split(':').includes(id));
      const go = async (row, sign, count = 2) => {
        await pageRowIn(page, row).first().click();
        await waitFor(
          () =>
            on(
              ([text, all]) =>
                [...document.querySelectorAll('[data-frame-box]')].filter((box) => box.innerHTML.includes(text))
                  .length === all && document.querySelectorAll('[data-frame-box]').length === all,
              [sign, count],
            ),
          `${row} stands`,
          30_000,
        ).catch(async (error) => {
          const boxes = await on(() =>
            [...document.querySelectorAll('[data-frame-key]')].map(
              (box) => `${box.dataset.frameKey} ${box.dataset.frameBox} ${box.textContent.trim().slice(-160)}`,
            ),
          );
          throw new Error(`${error.message}: ${boxes.join(' // ')} errors: ${opened.errors.join(' ').slice(0, 600)}`);
        });
        await page.waitForTimeout(1500);
      };
      const second = () => go('Zweite Seite', 'id="wort"', 4);
      const start = () => go('Startseite', '>Start</h1>');
      const words = () =>
        on(() =>
          [...document.querySelectorAll('[data-frame-box] #wort, [data-frame-box] #teil')].map(
            (one) => one.textContent,
          ),
        );
      const textsOf = (id) => on((one) => [...document.querySelectorAll(`#${one}`)].map((el) => el.textContent), id);
      const numbers = () => textsOf('nummer');
      const told = async () => (await textsOf('liste')).map((text) => text.trim().split(' ').filter(Boolean));
      const films = () =>
        on(() => [...document.querySelectorAll('#film')].map(({ paused, currentTime }) => [paused, currentTime]));
      const tone = () => on(() => getComputedStyle(document.querySelector('[data-frame-box] #ton')).color);
      const send = () =>
        on(() => {
          dispatchEvent(new Event('eigenes'));
          const shown = document.querySelector('[data-frame-box] [data-section]');
          shown.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
          shown.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
        });

      await page.waitForTimeout(2000);
      await second();
      await on(() => {
        globalThis.first = document.querySelector('[data-frame-box] #rolle');
        globalThis.first.scrollTop = 77;
      });
      const count = await numbers();
      await send();
      await page.waitForTimeout(500);
      const shown = await told();
      for (const list of shown)
        for (const word of ['fenster', 'uhr', 'bild']) assert.ok(list.includes(word), `the shown page: ${list}`);

      await start();
      assert.ok(await isKept('mehr'), `kept: ${await keptKeys()}`);
      const film = await films();
      const before = await told();
      await send();
      await send();
      await page.waitForTimeout(1000);
      assert.deepEqual(await told(), before, 'nothing of a page at rest runs');
      assert.deepEqual(await films(), film, 'its video stands');
      assert.ok(film.every(([paused]) => paused));
      const rows = await page.locator('nav[aria-label="Explorer"]').innerText();
      assert.ok(!rows.includes('Regal') && !rows.includes('Tafel'), 'the rows are those of the shown page');

      await second();
      assert.deepEqual(await numbers(), count, 'nothing is mounted again');
      assert.deepEqual(await on(() => [globalThis.first.isConnected, globalThis.first.scrollTop]), [true, 77]);
      const missed = (await told()).map((list, at) => list.slice(before[at].length));
      for (const list of missed) {
        assert.equal(list.filter((word) => word === 'fenster').length, 1, `the last window event arrives: ${list}`);
        assert.ok(list.includes('uhr') && list.includes('bild'), `and what it starts: ${list}`);
        assert.ok(!list.includes('taste') && !list.includes('zeiger'), `not what was meant for another page: ${list}`);
      }

      const files = filesOf(product);
      const write = async (path, text) => {
        await writeFile(join(opened.product, path), text);
        await page.waitForTimeout(2500);
      };
      const seen = async () => [...new Set(await words())].sort();
      await start();
      await write('pages/mehr/content.html', files['pages/mehr/content.html'].replace('Alt<', 'Neu<'));
      assert.equal(await isKept('mehr'), false, 'a changed file ends the rest');
      await second();
      assert.deepEqual(await seen(), ['Neu', 'Teil alt']);
      await start();
      assert.ok(await isKept('mehr'));
      const part = `elements/${product.part}/${product.part}.html`;
      await write(part, files[part].replace('Teil alt', 'Teil neu'));
      await second();
      assert.deepEqual(await seen(), ['Neu', 'Teil neu']);
      await start();
      assert.ok(await isKept('mehr'));
      await write('data/posten.json', rowsOf(5));
      await second();
      assert.deepEqual([...new Set(await textsOf('posten'))], ['5'], 'new rows');
      await start();
      assert.ok(await isKept('mehr'));
      const { colors } = (await startStateOf(opened.product)).colors;
      await write(THEMES_FILE, themesTextOf(productThemesOf(null, { ...colors, themes: undefined, ...PALETTE })));
      await second();
      assert.equal(await tone(), 'rgb(230, 161, 91)', 'the new colors');

      await start();
      assert.ok(await isKept('mehr'));
      await chooseProduct(page, /Produkt B/u);
      await page.waitForTimeout(2500);
      assert.deepEqual(await keptKeys(), [], 'another product ends the rest');
      await second();
      assert.deepEqual(await seen(), ['Fremd', 'Teil alt']);
      await chooseProduct(page, /Produkt A/u);
      await page.waitForTimeout(2500);
      await second();
      assert.deepEqual(await seen(), ['Neu', 'Teil neu']);
      await start();

      await go('Kaputte Seite', 'kaputt');
      await start();
      assert.equal(await isKept('wurf'), false, 'a page that throws is not kept');

      for (const color of ['red', 'green', 'blue']) await go(`Bild ${color}`, encodeURIComponent(`fill="${color}"`));
      await start();
      const left = await Promise.all(['mehr', 'bild-red', 'bild-green', 'bild-blue'].map(isKept));
      assert.deepEqual(left, [false, false, true, true], 'the oldest go first');
    },
  );

const LEFT_OPEN = {
  shop: (inner) => `<main data-section="regal" data-name="Regal"><h1>Regal</h1>${inner}</main>`,
  club: (inner) => `<article data-section="tafel" data-name="Tafel">${inner}<h2>Tafel</h2><p>Termine</p></article>`,
};
const OPENS = `import { afterEveryRender, afterNextRender, ElementRef, viewChild } from '@angular/core';
export class Seite {
  private readonly ding = viewChild.required<ElementRef<HTMLElement>>('ding');
  private readonly zahl = viewChild.required<ElementRef<HTMLElement>>('zahl');
  private laeufe = 0;
  private readonly start = afterNextRender(() => this.ding().nativeElement.OPEN());
  private readonly immer = afterEveryRender(() => { this.zahl().nativeElement.dataset['laeufe'] = String(++this.laeufe); });
}`;
const THROWS = `import { ElementRef, viewChild } from '@angular/core';
export class Seite {
  private readonly liste = viewChild.required<ElementRef<HTMLElement>>('liste');
  public constructor() {
    addEventListener('eigenes', () => { throw new Error('absichtlich'); });
    addEventListener('eigenes', () => { this.liste().nativeElement.textContent += 'danach '; });
  }
}`;
const leftFilesOf = (wrap) => ({
  'pages/start/page.html': '<main data-section="start" data-name="Start"><h1>Start</h1></main>',
  'pages/start/page.css': 'body { background: rgb(240, 240, 240); }',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...plain('blase', 'Blase Seite', {
    html: wrap('<i #zahl class="zahl"></i><div #ding class="ding" popover="auto">Blase</div>'),
    css: '.ding { width: 180px; height: 90px; background: rgb(200, 40, 40); }',
    source: OPENS.replace('OPEN', 'showPopover'),
  }),
  ...plain('fenster', 'Fenster Seite', {
    html: wrap('<i #zahl class="zahl"></i><dialog #ding class="ding">Fenster</dialog>'),
    css: '.ding { width: 180px; height: 90px; background: rgb(40, 40, 200); }',
    source: OPENS.replace("ElementRef<HTMLElement>>('ding", "ElementRef<HTMLDialogElement>>('ding").replace(
      'OPEN',
      'showModal',
    ),
  }),
  ...plain('wirft', 'Werfende Seite', { html: wrap('<output #liste class="liste"></output>'), source: THROWS }),
});

for (const [name, wrap] of Object.entries(LEFT_OPEN))
  test(
    `${name}: a page left with something open comes back with it, and what throws on return stops nothing`,
    { timeout: 400_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, leftFilesOf(wrap));
      const on = (work, arg) => canvas().evaluate(work, arg);
      const go = async (row, sign) => {
        await pageRowIn(page, row).first().click();
        await waitFor(
          () =>
            on((one) => {
              const boxes = [...document.querySelectorAll('[data-frame-box]')];

              return boxes.length === 2 && boxes.every((box) => box.querySelector(one));
            }, sign),
          `${row} stands`,
          30_000,
        );
        await page.mouse.move(2, 2);
        await page.waitForTimeout(2000);
      };
      const start = () => go('Startseite', '[data-section="start"]');
      const picture = () => page.locator('et-canvas').screenshot();
      const isKept = (id) =>
        on(
          (one) =>
            [...document.querySelectorAll('[data-kept]')].some((box) =>
              box.dataset.frameKey.split('|')[0].split(':').includes(one),
            ),
          id,
        );
      const opened = () =>
        on(() =>
          [...document.querySelectorAll('[data-frame-box] .ding')].map((one) => {
            const { x, y, width, height } = one.getBoundingClientRect();
            const box = one.closest('[data-frame-box]').getBoundingClientRect();

            return {
              isOpen: one.matches('dialog[open], :popover-open'),
              overlay: getComputedStyle(one).overlay,
              at: [x - box.x, y - box.y, width, height].map(Math.round),
            };
          }),
        );
      const runs = (id) =>
        on(
          (one) =>
            [...document.querySelectorAll(`[data-frame-key*=":${one}"] .zahl`)].map((el) => Number(el.dataset.laeufe)),
          id,
        );

      await page.waitForTimeout(2000);
      await start();
      const alone = await picture();
      for (const [id, row] of [
        ['blase', 'Blase Seite'],
        ['fenster', 'Fenster Seite'],
      ]) {
        await go(row, '.ding');
        const before = await opened();
        assert.ok(before.length === 2 && before.every(({ isOpen, at }) => isOpen && at[2] > 0), JSON.stringify(before));
        const left = await picture();
        await on(() => (globalThis.ding = document.querySelector('[data-frame-box] .ding')));

        await start();
        assert.ok(await isKept(id), `${id} is kept`);
        assert.ok(isSamePicture(await picture(), alone), `${id}: nothing of it shows over another page`);
        const count = await runs(id);
        assert.equal(count.length, 2);

        await go(row, '.ding');
        assert.ok(await on(() => globalThis.ding.isConnected), `${id}: nothing is mounted again`);
        assert.deepEqual(await opened(), before, `${id}: open as it was left`);
        assert.ok(isSamePicture(await picture(), left), `${id}: it looks as it was left`);
        assert.ok(
          (await runs(id)).every((all, at) => all > count[at]),
          `${id}: its render hooks run again`,
        );
        const traces = await on(async () => {
          for (const one of document.querySelectorAll('[data-frame-box] .ding'))
            if (one.matches(':popover-open')) one.hidePopover();
            else one.close();
          await new Promise((done) => setTimeout(done, 500));

          return document.querySelectorAll(
            '[data-frame-box] :is([data-studio-modal], [data-studio-around], [inert], studio-backdrop)',
          ).length;
        });
        assert.equal(traces, 0, `${id}: closed, it leaves nothing behind`);
        await start();
      }

      await go('Werfende Seite', '.liste');
      await start();
      assert.ok(await isKept('wirft'));
      await on(() => void dispatchEvent(new Event('eigenes')));
      await go('Werfende Seite', '.liste');
      const heard = await on(() =>
        [...document.querySelectorAll('[data-frame-box] .liste')].map((one) => one.innerText),
      );
      assert.deepEqual(
        heard.map((text) => text.trim()),
        ['danach', 'danach'],
        'the listener after the one that throws',
      );
      const shown = await on(() =>
        [...document.querySelectorAll('[data-frame-box]')].map((box) => box.textContent).join(),
      );
      assert.ok(!shown.includes('absichtlich'), 'no error box, as in a tab');
    },
  );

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
      await page.waitForTimeout(2000);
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
      canvas().evaluate((one) => document.querySelector('[data-frame-box] #stand')?.textContent === one, id);
    await page.waitForTimeout(2000);
    await pageRowIn(page, 'Eins Seite').first().click();
    await waitFor(() => stands('eins'), 'Eins Seite stands', 30_000);
    await page.waitForTimeout(1500);
    const { x, y, width, height } = await canvas().locator('[data-frame-box] .los').first().boundingBox();
    await pageRowIn(page, 'Zwei Seite').first().click();
    let pressed = 0;
    await waitFor(
      async () => {
        const isPreparing = await canvas().evaluate(
          () => !!document.querySelector('[data-frame-key]:not([data-frame-box], [data-kept]) #stand'),
        );
        await page.mouse.click(x + width / 2, y + height / 2);
        if (isPreparing && (await stands('eins'))) pressed++;

        return stands('zwei');
      },
      'Zwei Seite stands',
      30_000,
    );
    assert.ok(pressed > 0, 'clicked while both pages were mounted');
    const texts = await canvas().evaluate(() => [...document.querySelectorAll('#stand')].map((one) => one.textContent));
    assert.deepEqual(texts.toSorted(), ['eins', 'eins', 'zwei', 'zwei']);
  });

const SCROLLED = {
  shop: {
    html: '<main data-section="regal" data-name="Regal"><div class="aussen"><p>Oben</p><div class="innen"><p>Lang</p></div><p>Unten</p></div><div studio-component-kiste></div></main>',
    css: '.aussen { height: 200px; overflow: auto; } .aussen > p { height: 160px; } .innen { height: 120px; overflow: auto; } .innen p { width: 3000px; height: 900px; }',
    box: '<ul class="kiste"><li>Eins</li><li>Zwei</li></ul>',
    boxCss: '.kiste { height: 90px; overflow-y: scroll; } .kiste li { height: 300px; }',
  },
  club: {
    html: '<article data-section="tafel" data-name="Tafel"><h2>Tafel</h2><section studio-component-kiste></section><ol class="aussen"><li class="innen"><b>Breit</b></li><li>Rest</li></ol></article>',
    css: '.aussen { display: flex; flex-direction: column; max-height: 150px; overflow: auto; } .aussen li { flex: none; height: 260px; } .innen { overflow: scroll; } .innen b { display: block; width: 2400px; height: 1200px; }',
    box: '<div class="kiste"><p>Lang</p></div>',
    boxCss: '.kiste { display: grid; height: 60px; overflow: auto; } .kiste p { height: 700px; }',
  },
};

const openScrolled = async (t, name) => {
  const { html, css, box, boxCss } = SCROLLED[name];
  const opened = await openProduct(t, {
    ...leftFilesOf(LEFT_OPEN[name]),
    ...plain('lang', 'Lange Seite', { html, css }),
    ...plain('mitte', 'Mittlere Seite', { html: LEFT_OPEN[name]('<p class="mitte">Mitte</p>') }),
    'components/kiste/kiste.json': JSON.stringify({ name: 'Kiste', tag: name === 'shop' ? 'div' : 'section' }),
    'components/kiste/kiste.html': box,
    'components/kiste/kiste.css': `:host { display: block; } ${boxCss}`,
  });
  const { page, canvas } = opened;
  const on = (work, arg) => canvas().evaluate(work, arg);
  const go = async (row, sign) => {
    await on((one) => {
      globalThis.first = null;
      const look = () => {
        const boxes = [...document.querySelectorAll('[data-frame-box]')];
        if (!boxes.length || !boxes.every((all) => all.querySelector(one))) return requestAnimationFrame(look);
        globalThis.first = boxes.map((all) =>
          [...all.querySelectorAll('.aussen, .innen, .kiste')].map((el) => [el.className, el.scrollLeft, el.scrollTop]),
        );
      };
      requestAnimationFrame(look);
    }, sign);
    await row.first().click();
    await waitFor(() => on(() => !!globalThis.first), `${sign} stands`, 30_000);
    const first = await on(() => globalThis.first);
    await page.waitForTimeout(1500);

    return first;
  };
  const scroll = (by) =>
    on((more) => {
      for (const [at, all] of [...document.querySelectorAll('[data-frame-box]')].entries())
        for (const el of all.querySelectorAll('.aussen, .innen, .kiste')) {
          el.scrollTop = 30 + more + at;
          if (el.matches('.innen')) el.scrollLeft = 200 + more + at;
        }

      return [...document.querySelectorAll('[data-frame-box]')].map((all) =>
        [...all.querySelectorAll('.aussen, .innen, .kiste')].map((el) => [el.className, el.scrollLeft, el.scrollTop]),
      );
    }, by);
  await page.waitForTimeout(2000);

  return {
    ...opened,
    on,
    go,
    scroll,
    long: (sign = '.aussen') => go(pageRowIn(page, 'Lange Seite'), sign),
    middle: () => go(pageRowIn(page, 'Mittlere Seite'), '.mitte'),
    start: () => go(pageRowIn(page, 'Startseite'), '[data-section="start"]'),
    alone: () => go(componentRowsIn(page, 'Kiste'), '[data-studio-alone] .kiste'),
  };
};

for (const [name, { box }] of Object.entries(SCROLLED))
  test(
    `${name}: what is scrolled in a page stands there in the first frame after a return`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product: dir, go, scroll, long, middle, start, alone } = await openScrolled(t, name);
      await middle();
      await long();
      const left = await scroll(0);
      assert.ok(left.length === 2 && left.flat().every(([, , top]) => top >= 30), JSON.stringify(left));
      await middle();
      assert.deepEqual(await long(), left, 'after one page');
      await middle();
      await start();
      assert.deepEqual(await long(), left, 'a second return, after two pages');

      const moved = await scroll(25);
      await middle();
      assert.deepEqual(await long(), moved, 'scrolled on after a return');

      await alone();
      const own = await scroll(9);
      assert.ok(own.length && own.flat().some(([, , top]) => top >= 30), JSON.stringify(own));
      assert.deepEqual(await long(), moved, 'the page after a component was opened alone for the first time');
      assert.deepEqual(await alone(), own, 'the component alone');

      await long();
      await writeFile(join(dir, 'components/kiste/kiste.html'), box.replace('class="kiste"', 'class="kiste neu"'));
      await go(componentRowsIn(page, 'Kiste'), '[data-studio-alone] .neu');
      await go(pageRowIn(page, 'Lange Seite'), '.neu');
    },
  );

for (const name of Object.keys(SCROLLED))
  test(
    `${name}: a new file that no page at rest draws leaves them as they were left`,
    { timeout: 300_000 },
    async (t) => {
      const { product: dir, on, scroll, long, middle, start, alone } = await openScrolled(t, name);
      const drawing = join(dir, 'components/kiste/drawings/kiste/kiste.component.ts');
      await long();
      const left = await scroll(0);
      assert.ok(left.length === 2 && left.flat().every(([, , top]) => top >= 30), JSON.stringify(left));
      await middle();
      await on(() => (globalThis.mitte = document.querySelector('[data-frame-box] .mitte')));
      await start();
      assert.equal(existsSync(drawing), false);
      await alone();
      await waitFor(() => existsSync(drawing), 'the drawing file', 10_000);
      assert.deepEqual(await long(), left);
      await middle();
      assert.ok(await on(() => !!globalThis.mitte.closest('[data-frame-box]')), 'the other page is not mounted again');
    },
  );

for (const [name, { html, css, box }] of Object.entries(SCROLLED))
  test(`${name}: a page at rest comes back with what changed behind it`, { timeout: 300_000 }, async (t) => {
    const { page, product: dir, on, long, middle, alone } = await openScrolled(t, name);
    const write = async (path, text) => {
      await writeFile(join(dir, path), text);
      await page.waitForTimeout(2500);
    };
    const isKept = () => on(() => !!document.querySelector('[data-kept] .aussen'));
    const change = async (label, path, text, sign) => {
      await middle();
      assert.ok(await isKept(), `${label}: at rest`);
      await write(path, text);
      assert.equal(await isKept(), false, `${label}: the old picture is gone`);
      await long(sign);
    };
    const wordOf = (word) => `{ protected readonly wort = '${word}'; }`;
    const worded = (text) => text.replace(/class="(kiste|aussen)"/u, 'class="$1" [attr.data-wort]="wort"');

    await write('components/kiste/kiste.component.ts', `export class Kiste ${wordOf('alt')}`);
    await write('components/kiste/kiste.html', worded(box));
    await write('pages/lang/content.component.ts', `export class Seite ${wordOf('alt')}`);
    await write('pages/lang/content.html', worded(html));
    await write('pages/lang/content.css', `${css} .aussen { color: var(--accent); }`);
    await alone();
    await long('.kiste[data-wort="alt"]');
    await change(
      'a component',
      'components/kiste/kiste.component.ts',
      `export class Kiste ${wordOf('neu')}`,
      '.kiste[data-wort="neu"]',
    );
    await change(
      'the page itself',
      'pages/lang/content.component.ts',
      `export class Seite ${wordOf('neu')}`,
      '.aussen[data-wort="neu"]',
    );
    await middle();
    const { colors } = (await startStateOf(dir)).colors;
    await write(THEMES_FILE, themesTextOf(productThemesOf(null, { ...colors, themes: undefined, ...PALETTE })));
    await long();
    const tones = await on(() =>
      [...document.querySelectorAll('[data-frame-box] .aussen')].map((one) => getComputedStyle(one).color),
    );
    assert.deepEqual([...new Set(tones)], ['rgb(230, 161, 91)'], 'a shared style');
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
