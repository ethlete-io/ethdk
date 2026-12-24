import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { componentTypesOf } from './component-types.mjs';
import { strictErrorsOf } from './fixtures/strict-errors.mjs';
import { startStateOf } from './product-state.mjs';

const pathOf = (path) => fileURLToPath(new URL(path, import.meta.url));
const typesOf = (html, slots, componentOf) =>
  Object.fromEntries([...componentTypesOf({ html, slots }, componentOf)].map(([name, { type }]) => [name, type]));
const read = (expression) => ({ expression });

test('the type of an input follows from the place that reads it', () => {
  const html = `<b [class.x]="late()">{{ word() }} {{ count() }}</b><img [src]="photo() | assetUrl" [attr.title]="hint()" />
<input [checked]="on()" />@if (shown()) {<i></i>}@for (row of rows(); track $index) {<p>{{ row.label }}<img [src]="row.photo" /></p>}`;
  const slots = [
    { name: 'late', type: 'value', values: [read("a === 'x'"), read("b === 'x'")] },
    { name: 'word', type: 'text', values: ['a', 'b'] },
    { name: 'count', type: 'text', values: ['a', read('one.count')] },
    { name: 'photo', type: 'value', values: [read('one.photo'), read('two.photo')] },
    { name: 'hint', type: 'attribute' },
    { name: 'on', type: 'value' },
    { name: 'shown', type: 'flag' },
    { name: 'rows', type: 'rows', values: [{ rows: [{ label: 'a', photo: 'x' }, { photo: 'y' }] }] },
  ];
  assert.deepEqual(typesOf(html, slots), {
    late: 'boolean',
    word: 'string',
    count: 'string | number',
    photo: 'string',
    hint: 'string',
    on: 'boolean',
    shown: 'boolean',
    rows: '{ label?: string; photo: string }[]',
  });
  assert.equal(componentTypesOf({ html, slots }).get('photo').isPicture, true);
});

test('an input that ends as the name of an icon is an empty text without a value', () => {
  const inner = { html: '<studio-icon [name]="icon()" />', slots: [{ name: 'icon', type: 'value' }] };
  const html = '<p studio-component-inner [icon]="sign()"></p><b [title]="hint()"></b>';
  const slots = ['sign', 'hint'].map((name) => ({ name, type: 'value' }));
  const types = componentTypesOf({ html, slots }, () => inner);
  assert.deepEqual(
    [...types].map(([name, { type, isText }]) => [name, type, isText]),
    [
      ['sign', 'string', true],
      ['hint', 'string', false],
    ],
  );
});

test('an input that goes on to a component inside has the type it has there', () => {
  const inner = { html: '<img [src]="photo()" />', slots: [{ name: 'photo', type: 'value' }] };
  const html = '<div studio-component-inner [photo]="image()"></div>';
  assert.deepEqual(
    typesOf(html, [{ name: 'image', type: 'value' }], () => inner),
    { image: 'string' },
  );
});

const FURTHER = `<main><section data-section="liste" data-name="Liste"><h1>Liste</h1>
@for (one of zeilen; track one) { <p class="flex gap-2 p-2"><studio-icon class="size-5" [name]="zeichen(one)" /><strong>{{ one }}</strong></p> }
</section><section data-section="ende" data-name="Ende"><h2>Ende</h2>
@for (one of zeilen; track one) { <p class="flex gap-2 p-2"><studio-icon class="size-5" [name]="zeichen(one)" /><strong>{{ one }}</strong></p> }
</section></main>`;
const FURTHER_CLASS = `export class Zweite {
  zeilen = ['eins', 'zwei'];
  zeichen(one: string): string { return one === 'eins' ? 'check' : 'close'; }
}
`;
const componentsTextOf = async (product) => {
  const paths = (await readdir(join(product, 'components'), { recursive: true })).filter((path) =>
    path.endsWith('.html'),
  );

  return (await Promise.all(paths.map((path) => readFile(join(product, 'components', path), 'utf8')))).join('\n');
};

for (const name of ['tischlerei', 'lagerleitstand'])
  test(`${name}: the files of a picked page and a further page compile under strict`, async (t) => {
    const product = await mkdtemp(join(tmpdir(), 'types-'));
    t.after(() => rm(product, { recursive: true, force: true }));
    await cp(pathOf(`./fixtures/split-pages/${name}`), product, { recursive: true });
    const files = await readdir(join(product, 'pages/start/layouts-round-1'));
    const id = files.find((file) => file.endsWith('.html')).slice(0, -'.html'.length);
    await adoptOption(product, { step: 'startseite', round: 1, id });
    await startStateOf(product);
    assert.deepEqual(await strictErrorsOf(product), []);

    const round = join(product, 'pages/zweite/layouts-round-1');
    await mkdir(round, { recursive: true });
    await writeFile(join(round, 'a.json'), JSON.stringify({ name: 'A', why: 'Weil.', page: { name: 'Zweite' } }));
    await writeFile(join(round, 'a.html'), FURTHER);
    await writeFile(join(round, 'a.css'), '');
    await writeFile(join(round, 'a.component.ts'), FURTHER_CLASS);
    await adoptOption(product, { step: 'startseite', round: 1, id: 'a', pageId: 'zweite' });
    await startStateOf(product);
    assert.match(await componentsTextOf(product), /<studio-icon[^>]*\[name\]="\w+\(\)"/u);
    assert.deepEqual(await strictErrorsOf(product), []);
  });
