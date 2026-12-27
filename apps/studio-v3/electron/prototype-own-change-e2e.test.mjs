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
<span (document:keydown.escape)="klasseZu()"></span>
<input class="suche" type="search" />
<et-form-field><et-label>Holz</et-label><et-select class="wahl"><input etSelectSearch class="wahlsuche" />
<et-select-option value="eiche">Eiche</et-select-option><et-select-option value="esche">Esche</et-select-option></et-select></et-form-field></div>`;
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

/** At rest this handler gives `false`, and Angular prevents the default of every such key. */
const AT_REST = '(document:keydown.escape)="offen() && offen.set(false)"';
/** What Escape changes inside a field, each way beside an area at rest; `after` is what is left of it. */
const EMPTIED = {
  wert: { html: `<textarea class="wert" #wert (keydown.escape)="wert.value = ''"></textarea>` },
  signal: {
    html: `<input class="signal" #feld [value]="text()" (input)="text.set(feld.value)" (keydown.escape)="text.set('')" />`,
  },
  modell: {
    html: `<input class="modell" #modell (input)="modellText.set(modell.value)" (keydown.escape)="modellText.set('')" />`,
  },
  frei: { html: `<p class="frei" contenteditable #frei (keydown.escape)="frei.textContent = ''"></p>` },
  fokus: { html: '<input class="fokus" #fokus (keydown.escape)="fokus.blur()" />', after: 'Eiche' },
};
const FIELD_HTML = `<div class="probe"><button type="button" class="auf" (click)="offen.set(true)">Auf</button>
@if (offen()) {<p class="tafel">Offen</p>}<p class="stil" [style.display]="offen() ? 'block' : 'none'">Offen</p>
<span ${AT_REST}></span>${Object.values(EMPTIED)
  .map(({ html }) => html)
  .join('')}
<input class="haken" type="checkbox" #haken (keydown.escape)="haken.checked = false" /></div>`;
const FIELD_FIELDS = `export class Seite {
  protected offen = signal(false);
  protected text = signal('');
  protected modellText = signal('');
  private modell = viewChild('modell');
  private schreiben = effect(() => {
    const [feld, text] = [this.modell(), this.modellText()];
    queueMicrotask(() => { if (feld) feld.nativeElement.value = text; });
  });
`;

const filesOf = async (id, { html: ownHtml, fields } = { html: HTML, fields: FIELDS }) => {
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
    'pages/start/page.html': ownHtml + html,
    'pages/start/page.css': css + CSS,
    'pages/start/page.component.ts': source.replace('export class Seite {\n', fields),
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

      const screen = await open();
      const search = screen.locator('.suche');
      await search.click();
      await page.keyboard.type('Eiche');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      seen['a search field'] = [await screen.count(), (await screen.count()) && (await search.inputValue())];
      wanted['a search field'] = [1, ''];
      await leaves(screen, 'a search field, the next Escape');

      await open();
      const options = canvas().locator('et-select-option').filter({ visible: true });
      await screen.locator('.wahl').click();
      await waitFor(() => options.count(), 'the select opens', 10_000);
      await page.waitForTimeout(500);
      await page.keyboard.type('Eic');
      await page.waitForTimeout(500);
      seen.select = [await options.count()];
      for (let step = 0; step < 2; step++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(700);
        seen.select.push([await screen.count(), await options.count()]);
      }
      wanted.select = [1, [1, 2], [1, 0]];
      await leaves(screen, 'select, the next Escape');
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );

for (const product of ['tischlerei', 'lagerleitstand'])
  test(
    `${product}: a page at rest that listens to Escape is left, one whose field the key changes is not`,
    { timeout: 300_000 },
    async (t) => {
      const files = await filesOf(product, { html: FIELD_HTML, fields: FIELD_FIELDS });
      const { page, canvas, errors } = await openProduct(t, files);
      await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .probe').count(), 'the page', 60_000);
      await page.waitForTimeout(2000);
      const seen = {};
      const wanted = {};
      const open = () => openPrototype({ page, canvas: canvas() });
      const escape = async () => {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(700);
      };
      const note = (what, is, should) => Object.assign((seen[what] = is) && wanted, { [what]: should });
      const leaves = async (screen, what) => {
        await escape();
        note(`${what}, the next Escape`, [await screen.count()], [0]);
      };

      await leaves(await open(), 'nothing open');

      const screen = await open();
      await screen.locator('.auf').click();
      const areas = screen.locator('.tafel, .stil').filter({ visible: true });
      await waitFor(async () => (await areas.count()) === 2, 'the area opens', 10_000);
      await escape();
      note('area', [await screen.count(), await areas.count()], [1, 0]);
      await leaves(screen, 'area');

      for (const [name, { after = '' }] of Object.entries(EMPTIED)) {
        await open();
        const field = screen.locator(`.${name}`);
        const text = () => field.evaluate((element) => element.value ?? element.textContent);
        await field.click();
        await page.keyboard.type('Eiche');
        assert.equal(await text(), 'Eiche', name);
        await escape();
        note(name, [await screen.count(), (await screen.count()) && (await text())], [1, after]);
        await leaves(screen, name);
      }

      await open();
      await screen.locator('.haken').click();
      await escape();
      note('haken', [await screen.count(), await screen.locator('.haken:checked').count()], [1, 0]);
      await leaves(screen, 'haken');

      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );

/** The popovers of the page and what one Escape does to each: `closes` as in a browser tab, or it leaves the prototype. */
const POPOVERS = {
  fest: { kind: 'manual', closes: false },
  leicht: { kind: 'auto', closes: true },
  selbst: { kind: 'manual', closes: true },
  spaeter: { kind: 'manual', closes: true },
};
const POPOVER_HTML = `<div class="probe">
<button type="button" class="takt" (click)="takt(stand)">takt</button><p #stand>Stand</p>
<button type="button" class="verhindern" (click)="verhindert = true">verhindern</button>
${Object.entries(POPOVERS)
  .map(
    ([name, { kind }]) =>
      `<button type="button" class="auf-${name}" (click)="${name}.showPopover()">${name}</button>
<div class="pop ${name}" popover="${kind}" #${name}>${name}</div>`,
  )
  .join('\n')}
<span (document:keydown.escape)="zu(selbst, spaeter)"></span></div>`;
const POPOVER_FIELDS = `export class Seite {
  protected takt(stand) { setInterval(() => stand.classList.toggle('wach'), 10); }
  protected verhindert = false;
  protected zu(selbst, spaeter) {
    if (selbst.matches(':popover-open')) selbst.hidePopover();
    if (spaeter.matches(':popover-open')) setTimeout(() => spaeter.hidePopover());

    return !this.verhindert;
  }
`;

for (const product of ['tischlerei', 'lagerleitstand'])
  test(`${product}: an open popover keeps the Escape only when the key closes it`, { timeout: 300_000 }, async (t) => {
    const files = await filesOf(product, { html: POPOVER_HTML, fields: POPOVER_FIELDS });
    const { page, canvas, errors } = await openProduct(t, files);
    await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .probe').count(), 'the page', 60_000);
    await page.waitForTimeout(2000);
    const seen = {};
    const wanted = {};
    const screen = canvas().locator('[data-screen]');
    const shown = async () => [
      await screen.count(),
      await screen.locator('.pop').evaluateAll((all) => all.filter((one) => one.matches(':popover-open')).length),
    ];
    const start = async (names) => {
      await openPrototype({ page, canvas: canvas() });
      await screen.locator('.pop:popover-open').evaluateAll((all) => all.forEach((one) => one.hidePopover()));
      for (const name of names) await screen.locator(`.auf-${name}`).click();
      assert.deepEqual(await shown(), [1, names.length], `${names} open`);
    };
    const escape = async (what, should) => {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      seen[what] = await shown();
      wanted[what] = should;
    };

    for (const beside of ['', ', beside takt'])
      for (const [name, { closes }] of Object.entries(POPOVERS)) {
        await start([name]);
        if (beside) await screen.locator('.takt').evaluate((button) => button.click());
        await escape(`${name}${beside}`, closes ? [1, 0] : [0, 0]);
        if (closes) await escape(`${name}${beside}, the next Escape`, [0, 0]);
      }
    await start(['fest', 'leicht']);
    await escape('leicht over fest', [1, 1]);
    await escape('leicht over fest, the next Escape', [0, 0]);
    await start(['leicht']);
    await screen.locator('.verhindern').evaluate((button) => button.click());
    await escape('leicht, which the browser leaves open when the page prevents the key', [0, 0]);

    assert.deepEqual(seen, wanted);
    assert.deepEqual(errors, []);
  });
