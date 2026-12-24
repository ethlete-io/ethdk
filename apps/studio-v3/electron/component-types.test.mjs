import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NgtscProgram } from '@angular/compiler-cli';
import ts from 'typescript';
import { adoptOption } from './adopt.mjs';
import { componentTypesOf } from './component-types.mjs';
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

test('an input that goes on to a component inside has the type it has there', () => {
  const inner = { html: '<img [src]="photo()" />', slots: [{ name: 'photo', type: 'value' }] };
  const html = '<div studio-component-inner [photo]="image()"></div>';
  assert.deepEqual(
    typesOf(html, [{ name: 'image', type: 'value' }], () => inner),
    { image: 'string' },
  );
});

const strictErrorsOf = async (product) => {
  const files = (await readdir(product, { recursive: true }))
    .filter((path) => /^(?:pages\/start\/page|(elements|components)\/([^/]+)\/\2)\.component\.ts$/u.test(path))
    .map((path) => join(product, path));
  const options = {
    strict: true,
    strictTemplates: true,
    skipLibCheck: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    ignoreDeprecations: '6.0',
    types: [],
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    baseUrl: pathOf('../../../node_modules'),
    paths: {
      'studio:design': [pathOf('../src/canvas/studio-design.ts')],
      '@ethlete/*': [`${pathOf('../../../libs')}/*/src/index.ts`],
      '*': ['./*'],
    },
  };
  const program = new NgtscProgram(files, options, ts.createCompilerHost(options));
  await program.compiler.analyzeAsync();

  return [...program.getTsSemanticDiagnostics(), ...program.getNgSemanticDiagnostics()]
    .filter(({ file }) => file?.fileName.startsWith(product))
    .map(({ file, messageText }) => `${file.fileName}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`);
};

for (const name of ['tischlerei', 'lagerleitstand'])
  test(`${name}: the files of a picked page compile under strict`, async (t) => {
    const product = await mkdtemp(join(tmpdir(), 'types-'));
    t.after(() => rm(product, { recursive: true, force: true }));
    await cp(pathOf(`./fixtures/split-pages/${name}`), product, { recursive: true });
    const round = await readdir(join(product, 'pages/start/layouts-round-1'));
    const id = round.find((file) => file.endsWith('.html')).slice(0, -'.html'.length);
    await adoptOption(product, { step: 'startseite', round: 1, id });
    await startStateOf(product);
    assert.deepEqual(await strictErrorsOf(product), []);
  });
