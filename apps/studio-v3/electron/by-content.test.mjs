import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { onceByContent } from './by-content.mjs';
import { startStateOf, writeSources } from './product-state.mjs';

const FILES = {
  'data/zeilen.json': JSON.stringify({ name: 'Zeilen', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] }),
  'components/zeile/zeile.html': '<h3>Zeile</h3>',
  'components/zeile/zeile.css': 'h3 { margin: 0; }',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', tag: 'article' }),
  'pages/start/page.html':
    '<main><section data-section="oben" data-name="Oben"><h1>Oben</h1></section><section data-section="liste" data-name="Liste">@for (eintrag of zeilen(); track eintrag.titel) {<p>{{ eintrag.titel }}</p>}<article studio-component-zeile></article></section></main>',
  'pages/start/page.css': 'main { display: grid; }',
  'pages/start/page.json': JSON.stringify({ free: true, split: true }),
  'pages/start/oben-round-1/a.html': '<section data-section="oben" data-name="Oben"><h1>Weg a</h1></section>',
  'pages/start/oben-round-1/a.css': 'h1 { margin: 0; }',
  'pages/start/oben-round-1/a.json': JSON.stringify({ name: 'Weg a', why: 'Weil.', recommended: true }),
};

const CHANGES = {
  'the template of a part': ['components/zeile/zeile.html', '<h3 #titel>Neu</h3><et-nichts></et-nichts>'],
  'the tag of a part': ['components/zeile/zeile.json', JSON.stringify({ name: 'Zeile', tag: 'li' })],
  'the class of a part': [
    'components/zeile/zeile.component.ts',
    'export class DesignProduktComponentZeile {\n  offen = false;\n  um() {\n    this.offen = !this.offen;\n  }\n}\n',
  ],
  'the css of the page': ['pages/start/page.css', 'main { display: block; }'],
  'the order of the page': [
    'pages/start/page.html',
    '<main><section data-section="liste" data-name="Liste"><article studio-component-zeile></article></section><section data-section="oben" data-name="Oben"><h1>Oben</h1></section></main>',
  ],
  'the template of a round': [
    'pages/start/oben-round-1/a.html',
    '<section data-section="oben" data-name="Oben"><h1>Neu</h1><article studio-component-zeile></article></section>',
  ],
  'the css of a round': ['pages/start/oben-round-1/a.css', 'h1 { margin: 1rem; }'],
  'the rows of a data set': [
    'data/zeilen.json',
    JSON.stringify({ name: 'Zeilen', fields: { titel: 'Titel' }, rows: [{ titel: 'Zwei' }] }),
  ],
  'a data set that is gone': ['data/zeilen.json', null],
  'the foundations': ['foundations/spacing/spacing.json', '{ "kaputt": true }'],
};

const freshOf = async (folder) => {
  const code = `import { startStateOf } from ${JSON.stringify(new URL('./product-state.mjs', import.meta.url).href)};
    process.stdout.write(JSON.stringify(await startStateOf(${JSON.stringify(folder)})));`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], {
    maxBuffer: 2 ** 28,
  });

  return stdout;
};

const write = async (folder, file, text) => {
  await mkdir(dirname(join(folder, file)), { recursive: true });
  await (text === null ? rm(join(folder, file)) : writeFile(join(folder, file), text));
};

for (const [name, [file, text]] of Object.entries(CHANGES))
  test(`a state read after a change of ${name} equals the one of a fresh process`, { concurrency: true }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'by-content-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const folder = join(dir, '.ethlete/design/produkt');
    for (const [path, content] of Object.entries(FILES)) await write(folder, path, content);
    const before = JSON.stringify(await startStateOf(folder));
    assert.equal(JSON.parse(before).sectionRounds.length, 1);
    assert.equal(JSON.parse(before).page.components.length, 1);

    await write(folder, file, text);
    await writeSources(folder, { setsChange: true });
    const after = JSON.stringify(await startStateOf(folder));
    const part = await readFile(join(folder, 'components/zeile/zeile.component.ts'), 'utf8');

    assert.equal(after, await freshOf(folder));
    if (name === 'the class of a part') assert.match(part, /ChangeDetectionStrategy\.Eager/u);
    else assert.notEqual(after, before);
  });

test('a result is kept per content, the oldest goes first and a throw is not kept', () => {
  let calls = 0;
  const once = onceByContent(
    (text) => {
      calls += 1;
      if (text === 'x') throw new Error('x');

      return { text };
    },
    { limit: 2 },
  );
  assert.equal(once('a'), once('a'));
  once('b');
  once('a');
  once('c');
  assert.equal(calls, 3);
  once('a');
  assert.equal(calls, 3);
  once('b');
  assert.equal(calls, 4);
  assert.throws(() => once('x'));
  assert.throws(() => once('x'));
  assert.equal(calls, 6);
});
