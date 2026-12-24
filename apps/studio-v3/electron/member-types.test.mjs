import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { undoChange } from './adopt.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { designSourceOf } from './design-component.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { memberTypesOf } from './member-types.mjs';
import { startStateOf } from './product-state.mjs';
import { productWatchOf } from './product-watch.mjs';
import { SET_TYPES_FILE } from './set-types.mjs';
import { splitSectionsOf } from './split-page.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';
import { undoEntryOf } from './undo.mjs';

test('a member has its written type, one of an unknown class is unknown', () => {
  const types = memberTypesOf(`import { Thing } from '@ethlete/components';
export class Page { count = signal(1); rows = injectStudioRows('stock'); pick = (id: string) => this.count() > 1; thing = inject(Thing); }`);

  assert.equal(types.get('count'), 'WritableSignal<number>');
  assert.equal(types.get('rows'), "Signal<readonly StudioRow<'stock'>[]>");
  assert.equal(types.get('pick'), '(id: string) => boolean');
  assert.equal(types.get('thing') ?? 'unknown', 'unknown');
});

test('an element another section names may be undefined, and its reads say so', () => {
  const { elements } = splitSectionsOf({
    css: '',
    source: 'export class Page {}',
    html: `<section data-section="top"><input #field /></section><section data-section="list"><button (click)="field.focus()">{{ field.value }}</button></section>`,
  });

  assert.match(elements[0].source, /field = computed\(\(\) => this\.fieldQuery\(\)\?\.nativeElement\);/u);
  assert.match(elements[1].source, /fieldIn = input\.required<HTMLElementTagNameMap\['input'\] \| undefined>\(\);/u);
  assert.match(elements[1].html, /field\?\.focus\(\)">\{\{ field\?\.value \}\}/u);
});

test('a call or an assignment that takes a value of an element of another section waits for the element', () => {
  const { elements } = splitSectionsOf({
    css: '',
    source: `export class Page { last = ''; save = (value: string) => value; }`,
    html: `<section data-section="top"><input #field /></section><section data-section="list">@let typed = field.value;<button (click)="field.focus(); save(field.value)" (blur)="!save(field.value)" [title]="save(field.value)">{{ save(typed).length }}</button></section>`,
  });
  const { html } = elements[1];

  assert.match(html, /\(click\)="field\?\.focus\(\); field && save\(field\.value\)"/u);
  assert.match(html, /\(blur\)="!\(field \? save\(field\.value\) : undefined\)"/u);
  assert.match(html, /\[title\]="field \? save\(field\.value\) : undefined"/u);
  assert.match(html, /\{\{ typed !== undefined \? save\(typed\)\.length : undefined \}\}/u);
});

test('the tag of a section another one names has its type and is always there', () => {
  const { elements } = splitSectionsOf({
    css: '',
    source: 'export class Page { show(at: HTMLElement) {} }',
    html: `<section data-section="menu"><button (click)="show(goal)"></button></section><section #goal data-section="list" etProvideSurface="light"></section>`,
  });

  assert.match(elements[0].source, /goalIn = input\.required<HTMLElementTagNameMap\['section'\]>\(\);/u);
  assert.match(elements[0].html, /\(click\)="show\(goal\)"/u);
});

test('a generic method and a written any keep their type', () => {
  const types = memberTypesOf(`export class Page { choice = signal<any>(null);
    fits<T extends { kind: string }>(rows: readonly T[]): T[] { return rows.filter((row) => row.kind); } }`);

  assert.equal(types.get('choice'), 'WritableSignal<any>');
  assert.equal(types.get('fits'), '<T extends { kind: string }>(rows: readonly T[]) => T[]');
});

test('the head of a component names each type once, however often it is written', () => {
  const write = (source) =>
    designSourceOf({
      className: 'Part',
      selector: 'part',
      imports: [],
      source,
      files: { template: 'part.html', style: 'part.css', free: false },
    });
  const once = write(
    `export class Part {\n  a = input.required<Signal<readonly StudioRow<'stock'>[]>>();\n  b = input.required<WritableSignal<string>>();\n}\n`,
  );

  assert.match(once, /^import \{ Component, input, type Signal, type WritableSignal \} from '@angular\/core';$/mu);
  assert.match(once, /^import \{ type StudioRow \} from 'studio:design';$/mu);
  assert.equal(write(once), once);
});

const SET = JSON.stringify({ name: 'Stock', fields: { title: 'Title' }, rows: [{ title: 'One' }] });
const folderWith = async (t, files) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-set-types-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFiles(folder, files);

  return folder;
};
const listOf = (folder) => readFile(join(folder, SET_TYPES_FILE), 'utf8').catch(() => null);

const watchOf = (folder, stateOf = startStateOf) => {
  const run = { project: folder, generation: 0 };

  return { run, watch: productWatchOf({ run, emit: () => undefined, productFolderOf: () => folder, stateOf }) };
};

test('the list of the data sets names every set that can be read and is written only when they change', async (t) => {
  const folder = await folderWith(t, { 'data/stock.json': SET, 'data/more-stock.json': SET, 'data/broken.json': '{}' });
  const { watch } = watchOf(folder);
  await watch.emitStart('chat', 'shop');
  const { ino, mtimeMs } = await stat(join(folder, SET_TYPES_FILE));
  assert.match(await listOf(folder), /'more-stock': typeof import\('\.\/data\/more-stock\.json'\);/u);
  assert.doesNotMatch(await listOf(folder), /broken/u);

  await watch.emitStart('chat', 'shop');
  const again = await stat(join(folder, SET_TYPES_FILE));
  assert.deepEqual([again.ino, again.mtimeMs], [ino, mtimeMs]);

  await rm(join(folder, 'data'), { recursive: true });
  await watch.emitStart('chat', 'shop');
  assert.equal(await listOf(folder), null);
});

test('a state read that ends after its watch writes no list', async (t) => {
  const folder = await folderWith(t, { 'data/stock.json': SET });
  const { run, watch } = watchOf(folder, async (...args) => {
    const state = await startStateOf(...args);
    run.generation++;

    return state;
  });
  await watch.emitStart('chat', 'shop');
  assert.equal(await listOf(folder), null);
});

test('a change that brings a data set writes the list with it, and its undo takes only that set back', async (t) => {
  const folder = await folderWith(t, { 'pages/start/page.css': '' });
  const change = { next: { 'data/stock.json': SET }, remove: [] };
  const undo = await undoEntryOf(folder, { id: 'picked', text: '' }, change);
  const stop = useTextWriter(async (path, text) => {
    if (path.includes(SET_TYPES_FILE)) throw new Error('stopped');
    await writeFile(path, text);
  });
  try {
    await assert.rejects(replaceFiles(folder, { next: { ...change.next, ...undo.next }, remove: [] }), /stopped/u);
  } finally {
    stop();
  }
  await finishReplaceFiles(folder);
  assert.match(await listOf(folder), / stock: /u);

  await writeFiles(folder, { 'data/later.json': SET });
  await undoChange(folder, 'picked');
  assert.match(await listOf(folder), / later: /u);
  assert.doesNotMatch(await listOf(folder), / stock: /u);
});
