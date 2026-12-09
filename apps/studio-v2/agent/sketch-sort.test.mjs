import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { drawingSortFileOf, readDrawingSort } from '../server/drawing-sort.mts';
import { designRootOf, sketchDirOf, writeFileMaking, writeNote } from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const part = 'pages/catalog';
const sketch = 'pages-catalog';
const drawings = ['start-phone', 'start-desktop', 'empty-phone', 'empty-desktop', 'filter-phone', 'filter-desktop'];

const PAGE = `import { Component, input } from '@angular/core';

@Component({
  selector: 'et-catalog',
  template: \`<main>{{ films() }} {{ filter() }}</main>\`,
})
export default class CatalogPage {
  public films = input(12);
  public filter = input(false);
}
`;

const casesOf = () =>
  drawings.map((id) => {
    const [row = '', column = ''] = id.split('-');
    return {
      id,
      row,
      column,
      inputs: { films: row === 'empty' ? 0 : 12, filter: row === 'filter' },
      interaction: 'rest',
      theme: { surface: null, color: null },
    };
  });

function catalogProject(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sketch-sort-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const pageDir = join(designRoot, product, part);
  mkdirSync(pageDir, { recursive: true });
  writeFileSync(join(pageDir, DIRECTION_ENTRY), PAGE);
  writeFileSync(join(pageDir, 'cases.json'), JSON.stringify(casesOf()));
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'foundations/typography': {}, [part]: { variant: 'a' } }),
  );
  return { project, sketchDir: sketchDirOf(designRoot, product, sketch) };
}

function run(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 60000 });
  assert.ifError(result.error);
  return result;
}

function succeeds(project, ...args) {
  const { status, stderr, stdout } = run(project, ...args);
  assert.equal(status, 0, stderr);
  return stdout;
}

const sort = (project, drawing, to) =>
  run(project, 'sort', '--product', product, '--sketch', sketch, '--drawing', drawing, '--to', to);

const sortStepOf = (text) => text.split('\n').find((line) => line.startsWith('Sort the old drawings')) ?? '';

test('sort writes the destination next to the change sketch; --to none removes it again', (t) => {
  const { project, sketchDir } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);

  const sorted = sort(project, 'empty-phone', 'switch films=0');
  assert.equal(sorted.status, 0, sorted.stderr);
  assert.deepEqual(readDrawingSort(sketchDir), { 'empty-phone': { kind: 'switch', switch: 'films', value: 0 } });
  assert.match(sorted.stdout, /empty-phone → switch films=0/u);
  assert.match(
    sorted.stdout,
    /Still unsorted: start-phone, start-desktop, empty-desktop, filter-phone, filter-desktop/u,
  );

  assert.equal(sort(project, 'empty-phone', 'none').status, 0);
  assert.deepEqual(readDrawingSort(sketchDir), {});
});

test('sort of an unknown drawing exits 1 and lists the drawings of the page', (t) => {
  const { project, sketchDir } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);

  const refused = sort(project, 'nowhere', 'switch films=0');

  assert.equal(refused.status, 1);
  assert.ok(refused.stderr.includes(`drawings: ${drawings.join(', ')}`), refused.stderr);
  assert.equal(existsSync(drawingSortFileOf(sketchDir)), false);
});

test('edit names all six old drawings in the sort step; once all are sorted open names none', (t) => {
  const { project } = catalogProject(t);

  const step = sortStepOf(succeeds(project, 'edit', '--product', product, '--part', part));
  assert.match(step, /run node \S+ sort --product tomflix --sketch pages-catalog --drawing <id> --to /u);
  for (const id of drawings) assert.ok(step.includes(id), step);

  for (const id of drawings) assert.equal(sort(project, id, 'sub-part elements/catalog-list').status, 0);

  assert.equal(sortStepOf(succeeds(project, 'open', '--product', product)), '');
});

test('wait --once and open print the sort step of an open page change', (t) => {
  const { project } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  assert.equal(sort(project, 'start-phone', 'sub-part elements/catalog-list').status, 0);

  for (const text of [run(project, 'wait', '--product', product, '--once').stdout, succeeds(project, 'open')]) {
    const step = sortStepOf(text);
    assert.ok(step.includes('tomflix/pages-catalog'), text);
    assert.ok(!step.includes('start-phone ('), step);
    for (const id of drawings.slice(1)) assert.ok(step.includes(id), step);
  }
});

test('ready succeeds while drawings are unsorted: the sort is no ready gate', (t) => {
  const { project } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  succeeds(
    project,
    ...['describe', '--product', product, '--sketch', sketch, '--direction', 'a'],
    ...['--description', 'Idee', '--cost', 'wenig'],
  );

  succeeds(project, 'ready', '--product', product, '--sketch', sketch);
});

test('a worked-out page change creates each sorted sub-part with --parent, then waits for it', (t) => {
  const { project, sketchDir } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  const file = join(sketchDir, 'sketch.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), mode: 'work-out' }));
  for (const id of ['filter-phone', 'filter-desktop'])
    assert.equal(sort(project, id, 'sub-part components/filter-bar').status, 0);

  const create = `create --product ${product} --parent ${sketch} --layer components --name filter-bar`;
  assert.ok(run(project, 'wait', '--product', product, '--once').stdout.includes(create));

  succeeds(project, ...create.split(' '));
  const child = readFileSync(
    join(sketchDirOf(designRootOf(project), product, 'components-filter-bar'), 'a', DIRECTION_ENTRY),
    'utf8',
  );
  assert.ok(child.includes('export const switches = {"films":[12],"filter":[true]} as const;'), child);

  const waiting = run(project, 'wait', '--product', product, '--once').stdout;
  assert.ok(
    waiting.includes(`Change ${product}/${sketch} mode work-out waits for its open sub-sketches components/filter-bar`),
    waiting,
  );
  assert.ok(!waiting.includes(create), waiting);
});

test('a page change text names the switch value or the sub-part and forbids a second drawing', (t) => {
  const { project, sketchDir } = catalogProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  const file = join(sketchDir, 'sketch.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), mode: 'work-out' }));
  assert.equal(sort(project, 'empty-phone', 'switch films=0').status, 0);
  assert.equal(sort(project, 'filter-phone', 'sub-part components/filter-bar').status, 0);
  const noted = writeNote({
    designRoot: designRootOf(project),
    product,
    sketch,
    on: { direction: 'a' },
    text: 'Zustand leer neu',
    write: writeFileMaking,
  });
  assert.ok(noted.ok, JSON.stringify(noted));

  const work = run(project, 'wait', '--product', product, '--once').stdout;
  const line = work.split('\n').find((entry) => entry.startsWith(`Note ${product}/${sketch} `)) ?? '';
  assert.ok(line.includes('"Zustand leer neu"'), work);
  assert.ok(line.includes('films is a page switch (0): add the value there'), line);
  assert.ok(line.includes('filter is drawn by the sub-part components/filter-bar'), line);
  assert.ok(line.includes('Never add a second drawing of the page'), line);
});
