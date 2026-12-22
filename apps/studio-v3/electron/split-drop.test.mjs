import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { dropSection } from './adopt.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';

const place = (id, name, more = '') =>
  `<section studio-element-${id} data-section="${id}" data-name="${name}"${more}></section>`;
const element = (id, html, source = null) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: '',
  ...(source ? { [`elements/${id}/${id}.component.ts`]: source } : {}),
});

const open = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-split-drop-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, { 'pages/start/page.css': '', ...files });
  const before = await startStateOf(product);
  assert.equal(before.page.component.error, undefined);
  const read = (path) => readFile(join(product, path), 'utf8');

  return { product, read };
};

const drop = async ({ product }, id = 'regal') => {
  const broken = await dropSection(product, id);
  const { page } = await startStateOf(product);
  assert.equal(page.component.error, undefined);
  assert.ok(!page.sections.some((section) => section.id === id));

  return broken;
};

test('a section another one reads goes: the readers take null and one sentence names them', async (t) => {
  const app = await open(t, {
    'pages/start/page.html': `@let summe = regalElement.summe();
${place('kopf', 'Kopf', ' [summeIn]="summe" (auf)="regalElement.fenster().showModal()"')}
${place('regal', 'Regal', ' #regalElement')}
<p (click)="zeige()">{{ summe.text }} {{ regalElement.summe().text.length }}</p>
${place('fuss', 'Fuss')}`,
    'pages/start/page.component.ts':
      "export class Seite { protected readonly regal = viewChild<any>('regalElement'); protected zeige() { this.regal()!.fenster().showModal(); } }",
    ...element(
      'kopf',
      '@let summe = summeIn();\n<button (click)="auf.emit(); setze(summe)">{{ summe.text | uppercase }}</button><b [title]="kurz()">{{ (summe.zahl + 1).toFixed(2) }}</b>',
      `export class Kopf {
  public summeIn = input.required<any>();
  public auf = output<void>();
  protected kurz = computed(() => { const { text } = this.summeIn(); const summe = this.summeIn(); return summe.text.slice(0, 2) + text; });
  protected setze(summe: any) { summe.offen = true; return [...summe.liste]; }
}`,
    ),
    ...element(
      'regal',
      '<dialog #fensterRef></dialog>',
      "export class Regal { public fenster = viewChild<any>('fensterRef'); public summe = computed(() => ({ text: 'Zwei', zahl: 2 })); }",
    ),
    ...element('fuss', '<p>Ende</p>'),
  });
  const broken = await drop(app);
  assert.equal(
    broken,
    'Ohne „Regal“ funktioniert das nicht mehr: ein Bedienelement in „Kopf“, eine Angabe in „Kopf“, ein Bedienelement auf der Seite und eine Angabe auf der Seite.',
  );
  assert.equal(
    await app.read('pages/start/page.html'),
    `@let summe = $any(null);
${place('kopf', 'Kopf', ' [summeIn]="summe" (auf)="$any(null)"')}
<p (click)="zeige()">{{ summe?.text }} {{ $any(null) }}</p>
${place('fuss', 'Fuss')}`,
  );
  assert.equal(
    await app.read('elements/kopf/kopf.html'),
    '@let summe = summeIn();\n<button (click)="auf.emit(); setze(summe)">{{ summe?.text | uppercase }}</button><b [title]="kurz()">{{ (summe?.zahl == null ? null : (summe?.zahl + 1))?.toFixed(2) }}</b>',
  );
  const kopf = await app.read('elements/kopf/kopf.component.ts');
  assert.ok(kopf.includes('const { text } = (this.summeIn() ?? ({} as any));'), kopf);
  assert.ok(kopf.includes('return (summe?.text.slice(0, 2) == null ? null : summe?.text.slice(0, 2) + text);'), kopf);
  assert.ok(kopf.includes('if (summe) summe.offen = true; return [...(summe?.liste ?? [])];'), kopf);
  const seite = await app.read('pages/start/page.component.ts');
  assert.ok(seite.includes('regal = (): any => null;'), seite);
  assert.ok(seite.includes('this.regal()!?.fenster().showModal()'), seite);
  assert.ok(!existsSync(join(app.product, 'elements/regal')));
  assert.ok(!existsSync(join(app.product, 'start/replacing.json')));
});

test('a calculation and a text made with a value that is gone become nothing, not NaN or "undefined"', async (t) => {
  const app = await open(t, {
    'pages/start/page.html': `${place('kopf', 'Kopf', ' [summe]="regalElement.summe()" [doppelt]="regalElement.summe().zahl * 2"')}
${place('regal', 'Regal', ' #regalElement')}`,
    ...element(
      'kopf',
      '<p [title]="\'Summe: \' + summe().zahl + \' Euro\'">{{ summe().liste.length * (summe().zahl - 1) }} {{ (summe().zahl ?? 0) + 1 }}</p>{{ steuer().toFixed(2) }}{{ doppelt() / 2 }}{{ satz() }}<i (click)="merke.emit(summe().zahl + 1)">{{ 1 + 2 }}</i>',
      `export class Kopf {
  public summe = input.required<any>();
  public doppelt = input.required<number>();
  public merke = output<number>();
  protected steuer = computed(() => this.summe().zahl * 0.19);
  protected satz = computed(() => \`\${this.steuer()} Euro\`);
}`,
    ),
    ...element(
      'regal',
      '<p>Regal</p>',
      'export class Regal { public summe = computed(() => ({ zahl: 2, liste: [1] })); }',
    ),
  });
  await drop(app);
  assert.equal(
    await app.read('pages/start/page.html'),
    `${place('kopf', 'Kopf', ' [summe]="$any(null)" [doppelt]="$any(null)"')}\n`,
  );
  assert.equal(
    await app.read('elements/kopf/kopf.html'),
    '<p [title]="(summe()?.zahl == null ? null : \'Summe: \' + summe()?.zahl + \' Euro\')">{{ (summe()?.liste.length == null || summe()?.zahl == null ? null : summe()?.liste.length * (summe()?.zahl - 1)) }} {{ (summe()?.zahl ?? 0) + 1 }}</p>{{ steuer()?.toFixed(2) }}{{ (doppelt() == null ? null : doppelt() / 2) }}{{ satz() }}<i (click)="merke.emit(summe()?.zahl + 1)">{{ 1 + 2 }}</i>',
  );
  const kopf = await app.read('elements/kopf/kopf.component.ts');
  assert.ok(kopf.includes('computed(() => (this.summe()?.zahl == null ? null : this.summe()?.zahl * 0.19))'), kopf);
  assert.ok(kopf.includes('computed(() => (this.steuer() == null ? null : `${this.steuer()} Euro`))'), kopf);
});

test('links and labels to an id of the section, and a control only it showed, are named', async (t) => {
  const app = await open(t, {
    'pages/start/page.html': `${place('kopf', 'Kopf')}
${place('filter', 'Filter', ' [(sucheIn)]="suche" (sortiert)="sortiere($event)"')}
${place('regal', 'Regal', ' [suche]="suche()" [folge]="folge()"')}
${place('fuss', 'Fuss', ' (gemerkt)="merke($event)" [merkliste]="merkliste()"')}`,
    'pages/start/page.component.ts':
      "export class Seite { protected readonly suche = signal(''); protected readonly folge = signal('neu'); protected readonly merkliste = signal(''); protected sortiere(folge: string) { this.folge.set(folge); } protected merke(name: string) { this.merkliste.set(name); } }",
    ...element('kopf', '<a href="#angebote">Angebote</a><a href="#ende">Ende</a>'),
    ...element(
      'filter',
      '<input [value]="sucheIn()"><button (click)="sortiert.emit(\'alt\')">Sortieren</button>',
      'export class Filter { public sucheIn = model<any>(); public sortiert = output<string>(); }',
    ),
    ...element(
      'regal',
      '<h2 id="angebote">{{ suche() }} {{ folge() }}</h2>',
      'export class Regal { public suche = input<string>(); public folge = input<string>(); }',
    ),
    ...element(
      'fuss',
      '<p id="ende">{{ merkliste() }}</p>',
      'export class Fuss { public merkliste = input<string>(); public gemerkt = output<string>(); }',
    ),
  });
  assert.equal(
    await drop(app),
    'Ohne „Regal“ funktioniert das nicht mehr: ein Bedienelement in „Filter“ und ein Link in „Kopf“.',
  );
});

test('a section nothing needs goes without a word: rounds settled, the picked page kept, the last one stays', async (t) => {
  const page = `<main>\n  ${place('regal', 'Regal')}\n  ${place('fuss', 'Fuss')}\n</main>`;
  const app = await open(t, {
    'pages/start/page.html': page,
    'pages/start/previous/page.html': `<p>Alt</p>${place('regal', 'Regal')}`,
    'pages/start/changes.json': JSON.stringify({ settledAt: { fuss: 2 }, asked: ['regal', 'fuss'] }),
    ...element('regal', '<p>Regal</p>'),
    ...element('fuss', '<p>Ende</p>'),
  });
  for (const dir of ['regal-round-3', 'new-after-regal-round-1']) {
    await mkdir(join(app.product, 'pages/start', dir));
    await writeFile(join(app.product, 'pages/start', dir, 'a.html'), '<p>A</p>');
  }
  assert.equal(await drop(app), '');
  assert.equal(await app.read('pages/start/page.html'), `<main>\n  ${place('fuss', 'Fuss')}\n</main>`);
  assert.deepEqual(JSON.parse(await app.read('pages/start/changes.json')), {
    settledAt: { fuss: 2, regal: 3, 'new:regal': 1 },
    asked: ['fuss'],
  });
  assert.ok(existsSync(join(app.product, 'pages/start/previous/page.html')));
  assert.ok(!existsSync(join(app.product, 'elements/regal')));
  await assert.rejects(dropSection(app.product, 'regal'), /gibt es in pages\/start\/page\.html nicht/u);
  await assert.rejects(dropSection(app.product, 'fuss'), /Der letzte Abschnitt bleibt/u);
});

test('the folder of a section stays while another page places it', async (t) => {
  const app = await open(t, {
    'pages/start/page.html': `${place('regal', 'Regal')}\n${place('fuss', 'Fuss')}`,
    'pages/kontakt/page.html': place('regal', 'Regal'),
    ...element('regal', '<p>Regal</p>'),
    ...element('fuss', '<p>Ende</p>'),
  });
  assert.equal(await drop(app), '');
  assert.ok(existsSync(join(app.product, 'elements/regal/regal.html')));
});

const GRID = {
  'pages/start/page.html': `<main class="spalten breit">${place('filter', 'Filter')}
${place('regal', 'Regal')}</main>
<div class="spalten">${place('kopf', 'Kopf')}${place('fuss', 'Fuss')}</div>`,
  'pages/start/page.css': `.spalten { display: grid; gap: 8px; grid-template-columns: 300px 1fr; }
.breit { grid-template-areas: "filter regal"; padding: 4px; }
@media (max-width: 900px) { .breit { grid-template-columns: 200px 1fr; } }`,
  ...element('filter', '<p>Filter</p>'),
  ...element('regal', '<p>Regal</p>'),
  ...element('kopf', '<p>Kopf</p>'),
  ...element('fuss', '<p>Fuss</p>'),
  'elements/regal/regal.css': ':host { grid-area: regal; color: red; }',
};

test('the one section left in a row takes it: its columns go in every media rule, a shared rule keeps them elsewhere', async (t) => {
  const app = await open(t, GRID);
  await drop(app, 'filter');
  assert.equal(
    await app.read('pages/start/page.css'),
    `.spalten { display: grid; gap: 8px; }
.spalten:where(:not(:has(> [data-section="regal"]))) { grid-template-columns: 300px 1fr; }
.breit { padding: 4px; }
.spalten > [data-section="regal"] { grid-area: auto; }`,
  );
});

test('two sections left in a row, or a repeated one, keep the columns', async (t) => {
  const css = GRID['pages/start/page.css'];
  const three = await open(t, {
    ...GRID,
    'pages/start/page.html': GRID['pages/start/page.html'].replace('</main>', `${place('rand', 'Rand')}</main>`),
    ...element('rand', '<p>Rand</p>'),
  });
  await drop(three, 'filter');
  assert.equal(await three.read('pages/start/page.css'), css);

  const repeated = await open(t, {
    ...GRID,
    'pages/start/page.html': `<main class="spalten">${place('filter', 'Filter')}@for (n of [1, 2]; track n) {<p>{{ n }}</p>}</main>${place('kopf', 'Kopf')}`,
  });
  await drop(repeated, 'filter');
  assert.equal(await repeated.read('pages/start/page.css'), css);
});
