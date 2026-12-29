import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, pageRowIn } from './fixtures/explorer-rows.mjs';
import { LEFT_OPEN, leftFilesOf, PALETTE, plain } from './fixtures/kept-pages.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { startStateOf } from './product-state.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';

const SCROLLED = {
  shop: {
    tag: 'div',
    html: '<main data-section="regal" data-name="Regal"><div class="aussen"><p>Oben</p><div class="innen"><p>Lang</p></div><p>Unten</p></div><div studio-component-kiste></div></main>',
    css: '.aussen { height: 200px; overflow: auto; } .aussen > p { height: 160px; } .innen { height: 120px; overflow: auto; } .innen p { width: 3000px; height: 900px; }',
    box: '<ul class="kiste"><li>Eins</li><li>Zwei</li></ul>',
    boxCss: '.kiste { height: 90px; overflow-y: scroll; } .kiste li { height: 300px; }',
  },
  club: {
    tag: 'section',
    html: '<article data-section="tafel" data-name="Tafel"><h2>Tafel</h2><section studio-component-kiste></section><ol class="aussen"><li class="innen"><b>Breit</b></li><li>Rest</li></ol></article>',
    css: '.aussen { display: flex; flex-direction: column; max-height: 150px; overflow: auto; } .aussen li { flex: none; height: 260px; } .innen { overflow: scroll; } .innen b { display: block; width: 2400px; height: 1200px; }',
    box: '<div class="kiste"><p>Lang</p></div>',
    boxCss: '.kiste { display: grid; height: 60px; overflow: auto; } .kiste p { height: 700px; }',
  },
};

/** The drawing of a component holds the elements beside its use too, out of sight: `sign` alone is found there as well. */
const onPage = (sign) => `[data-design-host]:not([data-studio-alone-path]) ${sign}`;

const openScrolled = async (t, name) => {
  const { tag, html, css, box, boxCss } = SCROLLED[name];
  const opened = await openProduct(t, {
    ...leftFilesOf(LEFT_OPEN[name]),
    ...plain('lang', 'Lange Seite', { html, css }),
    ...plain('mitte', 'Mittlere Seite', { html: LEFT_OPEN[name]('<p class="mitte">Mitte</p>') }),
    'components/kiste/kiste.json': JSON.stringify({ name: 'Kiste', tag }),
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
    long: (sign = '.aussen') => go(pageRowIn(page, 'Lange Seite'), onPage(sign)),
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
      await long('.neu');
    },
  );

for (const [name, { tag }] of Object.entries(SCROLLED))
  test(
    `${name}: a new file that no page at rest draws leaves them as they were left`,
    { timeout: 300_000 },
    async (t) => {
      const { product: dir, on, scroll, long, middle, start, alone } = await openScrolled(t, name);
      const drawing = join(dir, 'components/kiste/drawings/leer/leer.component.ts');
      await long();
      const left = await scroll(0);
      assert.ok(left.length === 2 && left.flat().every(([, , top]) => top >= 30), JSON.stringify(left));
      await middle();
      await on(() => (globalThis.mitte = document.querySelector('[data-frame-box] .mitte')));
      await start();
      assert.equal(existsSync(drawing), false);
      await writeFile(
        join(dir, 'components/kiste/kiste.drawings.html'),
        `<div data-drawing="Leer"><${tag} studio-component-kiste></${tag}></div>`,
      );
      await waitFor(() => existsSync(drawing), 'the drawing file', 10_000);
      await alone();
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
