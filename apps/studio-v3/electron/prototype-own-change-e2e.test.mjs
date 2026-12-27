import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
/** What changes the page without the person: a timer that toggles a class, a frame loop that swaps nodes. */
const OWN_CHANGES = ['takt', 'schleife'];
/** How a page closes its own area on Escape: at once, by class, two frames later, by timer, after an await, keeping the key. */
const CLOSED_BY = ['gleich', 'klasse', 'bilder', 'zeit', 'warten', 'behalten'];
const ROW_AFTER_FRAMES = [1, 2, 3];

const HTML = `<div class="probe">
${OWN_CHANGES.map((name) => `<button type="button" class="${name}" (click)="${name}(stand)">${name}</button>`).join('')}
${CLOSED_BY.map((name) => `<button type="button" class="auf-${name}" (click)="offen.set('${name}')">${name}</button>`).join('')}
<button type="button" class="dazu" (click)="zeileDazu()">dazu</button>
<p #stand>Stand</p>@for (bild of [bild()]; track bild) {<b>{{ bild }}</b>}
@for (zeile of zeilen(); track zeile) {<i class="zeile">{{ zeile }}</i>}
<p class="tafel" [class.zu]="offen() !== 'klasse'">Offen</p>
@if (offen() && offen() !== 'klasse') {<p class="tafel" (document:keydown.escape)="schliessen()">Offen
<button type="button" class="innen" (keydown.escape)="behalten($event)">Innen</button></p>}
<span (document:keydown.escape)="klasseZu()"></span></div>`;
const CSS = '\n.probe { padding: 90px 16px 16px; } .tafel.zu { display: none; }';
const FIELDS = `export class Seite {
  protected offen = signal('');
  protected bild = signal(0);
  protected zeilen = signal([]);
  protected zeileDazu() { this.zeilen.update((zeilen) => [...zeilen, zeilen.length]); }
  protected takt(stand) { setInterval(() => stand.classList.toggle('wach'), 10); }
  protected schleife() { const weiter = () => { this.bild.update((bild) => bild + 1); requestAnimationFrame(weiter); }; weiter(); }
  protected async schliessen() {
    const zu = () => this.offen.set('');
    const art = this.offen();
    if (art === 'gleich') zu();
    if (art === 'bilder') requestAnimationFrame(() => requestAnimationFrame(zu));
    if (art === 'zeit') setTimeout(zu);
    if (art === 'warten') { await null; await null; zu(); }
  }
  protected klasseZu() { if (this.offen() === 'klasse') this.offen.set(''); }
  protected behalten(event) { if (this.offen() !== 'behalten') return; event.stopPropagation(); this.offen.set(''); }
`;

const filesOf = async (id) => {
  const root = join(PAGES, id);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const page = join(root, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) => readFile(`${page}.${ending}`, 'utf8')),
  );

  return {
    ...files,
    'pages/start/page.html': HTML + html,
    'pages/start/page.css': css + CSS,
    'pages/start/page.component.ts': source.replace('export class Seite {\n', FIELDS),
  };
};

/** Draws a row `after` frames behind the next Escape, from a loop that ran before the key: data that arrives just then. */
const giveRowAfter = (canvas, after) =>
  canvas.evaluate((frames) => {
    let left = null;
    addEventListener('keydown', () => (left = frames), { capture: true, once: true });
    const next = () => {
      if (left !== null && left-- === 0) {
        document.querySelector('[data-screen] .dazu').click();

        return;
      }
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }, after - 1);

for (const product of ['tischlerei', 'lagerleitstand'])
  test(
    `${product}: a page that changes by itself lets the Escape through, one that answers it keeps it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, errors } = await openProduct(t, await filesOf(product));
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .probe').count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      const seen = {};
      const wanted = {};
      const open = () => openPrototype({ page, canvas: canvas() });
      const leaves = async (screen, what) => {
        await page.keyboard.press('Escape');
        await waitFor(async () => !(await screen.count()), what, 3000).catch(() => null);
        seen[what] = await screen.count();
        wanted[what] = 0;
      };
      await leaves(await open(), 'a page that rests');
      for (const change of OWN_CHANGES) {
        const screen = await open();
        await screen.locator(`.${change}`).click();
        await page.waitForTimeout(300);
        await leaves(screen, `${change}, nothing open`);
      }
      for (const after of ROW_AFTER_FRAMES) {
        const screen = await open();
        await giveRowAfter(canvas(), after);
        await leaves(screen, `a row ${after} frames after the key`);
      }
      for (const change of [null, ...OWN_CHANGES])
        for (const way of CLOSED_BY) {
          const screen = await open();
          const panel = screen.locator('.tafel').filter({ visible: true });
          if (change) await screen.locator(`.${change}`).click();
          await screen.locator(`.auf-${way}`).click();
          await waitFor(() => panel.count(), `${way} opens`, 10_000);
          if (way === 'behalten') await screen.locator('.innen').click();
          await page.keyboard.press('Escape');
          await page.waitForTimeout(700);
          const what = `${way}, beside ${change}`;
          seen[what] = [await screen.count(), await panel.count()];
          wanted[what] = [1, 0];
          if (await screen.count()) await leaves(screen, `${what}, the next Escape`);
        }
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
