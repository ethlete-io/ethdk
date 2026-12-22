import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renamedSplitOf } from './split-rename.mjs';

const FILES = {
  'pages/start/page.html': `<header studio-element-top data-section="top" data-name="Top" class="top"></header><p>studio-element-top</p>`,
  'pages/start/page.css': `.top { color: red }`,
  'pages/start/page.component.ts': `import { DesignShopElementTop } from '../../elements/top/top.component';\n@Component({ imports: [DesignShopElementTop] })\nexport class DesignShopStartPage {}\n`,
  'elements/top/top.json': JSON.stringify({ name: 'Top', page: 'start', tag: 'header' }),
  'elements/top/top.html': `<div studio-component-row text="One" [new]="true" [class.new]="isNew" (hit)="go('text')" class="row"></div><div studio-component-row-2 [text]="text"></div>`,
  'elements/top/top.css': `:where([data-section], [studio-component-row], [studio-component-row-2]) .a {}`,
  'elements/top/top.component.ts': `export class DesignShopElementTop {}\n`,
  'components/row/row.json': JSON.stringify({ name: 'Row', tag: 'div' }),
  'components/row/row.html': `<b [title]="&quot;a &quot; + text()">{{ text() }} text {{ other.text }}</b>@if (new()) {<i>{{ text() }}</i>}<u (click)="hit.emit($event)"></u>@for (cell of cells(); track cell) {<s></s>}`,
  'components/row/row.css': `:host(.row) { color: red }`,
  'components/row/row.component.ts': `import { DesignShopComponentRow2 } from '../row-2/row-2.component';\n@Component({ selector: 'div[studio-component-row]', imports: [DesignShopComponentRow2], templateUrl: './row.html', styleUrl: './row.css' })\nexport class DesignShopComponentRow {\n  public readonly text = input<unknown>('');\n  public readonly new = input<unknown>();\n  public readonly hit = output<unknown>();\n  public readonly cells = input<unknown>();\n  protected readonly twice = computed(() => this.text() + 'text');\n}\n`,
  'components/row-2/row-2.json': JSON.stringify({ name: 'Row', tag: 'div' }),
  'components/row-2/row-2.html': `{{ text() }}`,
  'components/row-2/row-2.css': ``,
  'components/row-2/row-2.component.ts': `export class DesignShopComponentRow2 {\n  public readonly text = input<unknown>('');\n}\n`,
};
const renamed = (names, options) => renamedSplitOf(FILES, { names }, options);
const reasonsOf = ({ skipped }) => skipped.map(({ key }) => key);

test('a name moves the folder, tag, class, selector, imports, label and css of its Baustein', () => {
  const { files, skipped } = renamed({ 'elements/top': 'Kopf "Bühne"', 'components/row': 'Öffnungszeiten' });
  assert.deepEqual(skipped, []);
  assert.deepEqual(
    Object.keys(files),
    Object.keys(FILES).map((path) =>
      path.replaceAll('/top', '/kopf-buehne').replaceAll(/\/row(?=[/.])/gu, '/oeffnungszeiten'),
    ),
  );
  assert.equal(
    files['pages/start/page.html'],
    `<header studio-element-kopf-buehne data-section="top" data-name="Kopf &quot;Bühne&quot;" class="top"></header><p>studio-element-top</p>`,
  );
  assert.match(
    files['pages/start/page.component.ts'],
    /import \{ DesignShopElementKopfBuehne \} from '\.\.\/\.\.\/elements\/kopf-buehne\/kopf-buehne\.component';\n.*imports: \[DesignShopElementKopfBuehne\]/u,
  );
  assert.equal(JSON.parse(files['elements/kopf-buehne/kopf-buehne.json']).name, 'Kopf "Bühne"');
  assert.deepEqual(JSON.parse(files['components/oeffnungszeiten/oeffnungszeiten.json']), {
    name: 'Öffnungszeiten',
    tag: 'div',
  });
  assert.equal(
    files['elements/kopf-buehne/kopf-buehne.css'],
    `:where([data-section], [studio-component-oeffnungszeiten], [studio-component-row-2]) .a {}`,
  );
  const source = files['components/oeffnungszeiten/oeffnungszeiten.component.ts'];
  assert.match(source, /DesignShopComponentRow2 \} from '\.\.\/row-2\/row-2\.component'/u);
  assert.match(source, /selector: 'div\[studio-component-oeffnungszeiten\]'/u);
  assert.match(source, /templateUrl: '\.\/oeffnungszeiten\.html', styleUrl: '\.\/oeffnungszeiten\.css'/u);
  assert.match(source, /class DesignShopComponentOeffnungszeiten \{/u);
});

test('an input is renamed where it is declared, read and given, and nowhere else', () => {
  const { files, renamed: map } = renamed({
    'components/row.text': 'Preis je Stück',
    'components/row.new': 'istNeu',
    'components/row.hit': 'bestellt',
  });
  assert.deepEqual(map, {
    'components/row.text': 'preisJeStueck',
    'components/row.new': 'istNeu',
    'components/row.hit': 'bestellt',
  });
  assert.equal(
    files['elements/top/top.html'],
    `<div studio-component-row preisJeStueck="One" [istNeu]="true" [class.new]="isNew" (bestellt)="go('text')" class="row"></div><div studio-component-row-2 [text]="text"></div>`,
  );
  assert.equal(
    files['components/row/row.html'],
    `<b [title]="&quot;a &quot; + preisJeStueck()">{{ preisJeStueck() }} text {{ other.text }}</b>@if (istNeu()) {<i>{{ preisJeStueck() }}</i>}<u (click)="bestellt.emit($event)"></u>@for (cell of cells(); track cell) {<s></s>}`,
  );
  const source = files['components/row/row.component.ts'];
  assert.match(source, /readonly preisJeStueck = input<unknown>\(''\);\n.*readonly istNeu = /u);
  assert.match(source, /this\.preisJeStueck\(\) \+ 'text'/u);
  assert.equal(files['components/row-2/row-2.html'], `{{ text() }}`);
});

test('a bad entry is skipped alone', () => {
  const result = renamed({
    'elements/top': 'Kopfzeile',
    'elements/gone': 'Fort',
    'components/row': 'Button',
    'components/row-2': 'Kopfzeile',
    'components/row.gone': 'fort',
    'components/row.text': 'title',
    'components/row.new': 'class',
    'components/row.hit': 'click',
    'components/row.cells': 'cell',
    'components/row-2.text': 'Wert',
  });
  assert.deepEqual(result.renamed, { 'elements/top': 'kopfzeile', 'components/row-2.text': 'wert' });
  assert.deepEqual(
    reasonsOf(result).sort(),
    [
      'elements/gone',
      ...['', '-2', '.cells', '.gone', '.hit', '.new', '.text'].map((end) => `components/row${end}`),
    ].sort(),
  );
  for (const name of [
    '',
    '  ',
    '???',
    'x'.repeat(200),
    7,
    null,
    ['Kopf'],
    { name: 'Kopf' },
    'et-button',
    'studio-media',
  ])
    assert.deepEqual(renamed({ 'elements/top': name }).files, FILES, String(name));
  assert.deepEqual(renamed({ 'elements/top': 'Kopf' }, { taken: ['kopf'] }).files, FILES);
});

test('names can be exchanged, and a name whose owner keeps it stays in use', () => {
  const { files } = renamed({ 'components/row.new': 'text', 'components/row.text': 'preis' });
  assert.match(files['components/row/row.html'], /\{\{ preis\(\) \}\}.*@if \(text\(\)\)/u);
  assert.deepEqual(renamed({ 'components/row.new': 'text', 'components/row.text': 'title' }).files, FILES);
  assert.deepEqual(renamed({ 'elements/top': 'Row' }).files, FILES);
  const swapped = renamed({ 'elements/top': 'Row', 'components/row': 'Top', 'components/row-2': 'Zeile' });
  assert.deepEqual(swapped.renamed, { 'elements/top': 'row', 'components/row': 'top', 'components/row-2': 'zeile' });
  assert.match(swapped.files['elements/row/row.html'], /^<div studio-component-top .*<div studio-component-zeile /u);
});

test('an answer that is none leaves the files as they are', () => {
  for (const answer of [
    undefined,
    null,
    'text',
    7,
    [],
    {},
    { names: null },
    { names: 'text' },
    { names: ['a'] },
    { names: {} },
  ])
    assert.deepEqual(renamedSplitOf(FILES, answer).files, FILES);
});

test('a component without its label file stands already and keeps its names', () => {
  const files = Object.fromEntries(Object.entries(FILES).filter(([path]) => path !== 'components/row/row.json'));
  const names = { 'components/row': 'Zeile', 'components/row.text': 'wert', 'elements/top': 'Row' };
  const result = renamedSplitOf(files, { names });
  assert.deepEqual(result.files, files);
  assert.equal(result.skipped.length, 3);
});
