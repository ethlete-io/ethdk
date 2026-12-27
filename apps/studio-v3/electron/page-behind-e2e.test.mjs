import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, SHOP } from './fixtures/further-canvas.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const CLASS_FILE = 'pages/start/page.component.ts';
const NAMES = ['takt', 'bild', 'kette', 'reihen', 'reihenbild', 'frei', 'bau', 'haken', 'spaet'];
const rowsOf = (count) =>
  JSON.stringify({
    name: 'Posten',
    fields: { titel: 'Titel' },
    rows: Array.from({ length: count }, (_, at) => ({ titel: `Posten ${at + 1}` })),
  });
const PAGE = `
  protected readonly stand = 'eins';
  protected readonly takt = signal(0);
  protected readonly bild = signal(0);
  protected readonly kette = signal(0);
  private readonly start = afterNextRender(() => {
    setInterval(() => this.takt.update((n) => n + 1), 200);
    const lauf = () => { this.bild.update((n) => n + 1); requestAnimationFrame(lauf); }; requestAnimationFrame(lauf);
    const weiter = () => { this.kette.update((n) => n + 1); setTimeout(weiter, 300); }; setTimeout(weiter, 300);
  });
`;
const PART = `
  public posten = input.required<unknown[]>();
  protected readonly reihen = signal(0);
  protected readonly reihenbild = signal(0);
  protected readonly frei = signal(0);
  private readonly ohne = effect(() => { if (this.posten().length < 4) return; untracked(() => setInterval(() => this.frei.update((n) => n + 1), 200)); });
  private readonly zaehlen = effect((ende) => {
    if (this.posten().length < 4) return;
    const uhr = setInterval(() => this.reihen.update((n) => n + 1), 200);
    let bild = 0; const lauf = () => { this.reihenbild.update((n) => n + 1); bild = requestAnimationFrame(lauf); }; bild = requestAnimationFrame(lauf);
    ende(() => { clearInterval(uhr); cancelAnimationFrame(bild); });
  });
`;
const NEW_PART = `import { afterNextRender, signal } from '@angular/core';
export class Neu {
  protected readonly bau = signal(0);
  protected readonly haken = signal(0);
  protected readonly spaet = signal(0);
  constructor() {
    setInterval(() => this.bau.update((n) => n + 1), 200);
    afterNextRender(() => { const lauf = () => { this.haken.update((n) => n + 1); requestAnimationFrame(lauf); }; requestAnimationFrame(lauf); });
  }
  ngOnInit() { const weiter = () => { this.spaet.update((n) => n + 1); setTimeout(weiter, 300); }; setTimeout(weiter, 300); }
}`;
const moving = (files, element) => {
  const at = `elements/${element}/${element}`;
  const into = (text) => (head) => head + text;

  return {
    ...files,
    'data/posten.json': rowsOf(3),
    'components/neu/neu.json': '{ "name": "Neu" }',
    'components/neu/neu.html':
      '<b class="p-bau">{{ bau() }}</b> <b class="p-haken">{{ haken() }}</b> <b class="p-spaet">{{ spaet() }}</b>',
    'components/neu/neu.css': ':host { display: block; }',
    'components/neu/neu.component.ts': NEW_PART,
    'pages/start/page.html': `<div class="p-dreh">{{ stand }}</div>${['takt', 'bild', 'kette'].map((name) => `<p class="p-${name}">{{ ${name}() }}</p>`).join('')}${files['pages/start/page.html'].replace(`data-section="${element}"`, `data-section="${element}" [posten]="posten()"`)}`,
    'pages/start/page.css': `${files['pages/start/page.css']}\n@keyframes dreh { to { transform: translateX(200px); } } .p-dreh { width: 60px; animation: dreh 1.3s linear infinite; }`,
    [CLASS_FILE]: `import { afterNextRender, signal } from '@angular/core';\n${files[CLASS_FILE].replace(/export class \w+ \{/u, into(PAGE))}`,
    [`${at}.html`]: `${files[`${at}.html`]}<p class="p-reihen">{{ reihen() }}</p><p class="p-reihenbild">{{ reihenbild() }}</p><p class="p-frei">{{ frei() }}</p>@if (posten().length > 3) {<div studio-component-neu></div>}@for (eins of posten(); track $index) {<i class="p-eins"></i>}`,
    [`${at}.component.ts`]: `import { effect, input, signal, untracked } from '@angular/core';\n${(files[`${at}.component.ts`] ?? `export class ${element} {}`).replace(/export class \w+ \{/u, into(PART))}`,
  };
};
const START = `const start = () => setInterval(() => this.hook.update((n) => n + 1), 200);
    const startLate = async () => { await null; setInterval(() => this.wartet.update((n) => n + 1), 200); };
    start(); void startLate();`;
const COUNTERS = `
  protected readonly hook = signal(0);
  protected readonly wartet = signal(0);`;
const HOOKS = {
  afterRenderEffect: `${COUNTERS}
  public posten = input.required<unknown[]>();
  private readonly spaeter = afterRenderEffect(() => {
    if (this.posten().length < 4) return;
    ${START}
  });
`,
  afterEveryRender: `${COUNTERS}
  private readonly wurzel = inject(ElementRef).nativeElement as HTMLElement;
  private laeuft = false;
  private readonly spaeter = afterEveryRender(() => {
    if (this.laeuft || this.wurzel.querySelectorAll('.p-eins').length < 4) return;
    this.laeuft = true;
    ${START}
  });
`,
};
const HOOK_COUNTERS = '<p class="p-hook">{{ hook() }}</p><p class="p-wartet">{{ wartet() }}</p>';
/** Only the one hook: an effect() or a new part beside it would lead its timers to the page. */
const hooked = (files, element, hook) => {
  const at = `elements/${element}/${element}`;
  const isPart = hook === 'afterRenderEffect';
  const withHook = (source) =>
    `import { ${hook}, ${isPart ? '' : 'ElementRef, inject, '}input, signal } from '@angular/core';\n${source.replace(/export class \w+ \{/u, (head) => head + HOOKS[hook])}`;
  const partClass = files[`${at}.component.ts`] ?? `export class ${element} {}`;
  const rows = '@for (eins of posten(); track $index) {<i class="p-eins"></i>}';
  const given = files['pages/start/page.html'].replace(
    `data-section="${element}"`,
    `data-section="${element}" [posten]="posten()"`,
  );

  return {
    ...files,
    'data/posten.json': rowsOf(3),
    'pages/start/page.html': isPart ? given : `${HOOK_COUNTERS}${given}`,
    [`${at}.html`]: `${files[`${at}.html`]}${isPart ? HOOK_COUNTERS : ''}${rows}`,
    [`${at}.component.ts`]: isPart
      ? withHook(partClass)
      : `import { input } from '@angular/core';\n${partClass.replace(/export class \w+ \{/u, (head) => `${head} public posten = input.required<unknown[]>();`)}`,
    ...(isPart ? {} : { [CLASS_FILE]: withHook(files[CLASS_FILE]) }),
  };
};
const look = (box) =>
  box.evaluate(
    (element, names) => ({
      ...Object.fromEntries(names.map((name) => [name, element.querySelector(`.p-${name}`)?.textContent])),
      dreh: element.querySelector('.p-dreh') && getComputedStyle(element.querySelector('.p-dreh')).transform,
    }),
    [...NAMES, 'hook', 'wartet'],
  );
const frameOf = (canvas, device) => canvas().locator(`[data-frame-box="page:${device}"]`);
const movedIn = async (box) => {
  const seen = [];
  for (let at = 0; at < 11; at++) {
    seen.push(await look(box));
    await wait(300);
  }

  return Object.keys(seen[0]).filter((name) => new Set(seen.map((one) => one[name])).size > 1);
};
const DEVICES = ['desktop', 'phone'];
const stepsOf = ({ canvas, product }) => ({
  ready: async () => {
    for (const device of DEVICES) await waitFor(() => frameOf(canvas, device).locator('[data-ready]').count(), device);
  },
  rests: async (step) => {
    // The clock of a page runs its timers to their end before it stands, which takes seconds on a slow machine.
    const until = Date.now() + 30_000;
    const moved = {};
    do {
      await wait(1000);
      for (const device of DEVICES) moved[device] = await movedIn(frameOf(canvas, device));
    } while (Object.values(moved).flat().length && Date.now() < until);
    assert.deepEqual(moved, { desktop: [], phone: [] }, step);
  },
  giveRows: async (count) => {
    await writeFile(join(product, 'data/posten.json'), rowsOf(count));
    for (const device of DEVICES)
      await waitFor(
        async () => (await frameOf(canvas, device).locator('.p-eins').count()) === count,
        `${count} rows, ${device}`,
        20_000,
      );
  },
});
const PRODUCTS = [
  ['shop', SHOP, 'regal'],
  ['club', CLUB, 'spieltag'],
];

for (const [name, files, element] of PRODUCTS)
  test(
    `what new content starts on a page rests on the canvas and runs in the prototype: ${name}`,
    { timeout: 240_000 },
    async (t) => {
      const { page, canvas, product, errors } = await openProduct(t, moving(files, element));
      const { ready, rests, giveRows } = stepsOf({ canvas, product });
      await ready();

      await giveRows(5);
      await rests('new rows');
      await giveRows(3);
      const screen = await openPrototype({ page, canvas: canvas() });
      await giveRows(6);
      await waitFor(() => screen.locator('.p-bau').count(), 'the new rows in the prototype', 10_000);
      assert.deepEqual(await movedIn(screen), [...NAMES, 'dreh'], 'the prototype moves');
      const file = join(product, CLASS_FILE);
      await writeFile(file, (await readFile(file, 'utf8')).replace("'eins'", "'zwei'"));
      await waitFor(
        async () => (await frameOf(canvas, 'desktop').locator('.p-dreh').textContent()) === 'zwei',
        'the new class',
        20_000,
      );
      await leavePrototype({ page, canvas: canvas() });
      await rests('new rows and a new class behind the prototype');
      assert.deepEqual(errors, []);
    },
  );

for (const [name, files, element] of PRODUCTS)
  for (const hook of Object.keys(HOOKS))
    test(
      `what a later run of ${hook} starts rests on the canvas and runs in the prototype: ${name}`,
      { timeout: 240_000 },
      async (t) => {
        const { page, canvas, product, errors } = await openProduct(t, hooked(files, element, hook));
        const { ready, rests, giveRows } = stepsOf({ canvas, product });
        await ready();
        await rests('three rows');
        await giveRows(5);
        await rests('new rows');
        await giveRows(3);
        const screen = await openPrototype({ page, canvas: canvas() });
        await giveRows(6);
        await waitFor(async () => (await screen.locator('.p-eins').count()) === 6, 'the rows in the prototype', 10_000);
        assert.deepEqual(await movedIn(screen), ['hook', 'wartet'], 'the prototype moves');
        await leavePrototype({ page, canvas: canvas() });
        await rests('new rows behind the prototype');
        assert.deepEqual(errors, []);
      },
    );
