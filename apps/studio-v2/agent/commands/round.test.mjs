import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
  designRootOf,
  emptyDirectionSource,
  partHashOf,
  pickDirection,
  readJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../../server/sketch-actions.mts';
import { sketchProgress } from '../../server/sketch-progress.mts';
import { DIRECTION_ENTRY } from '../../server/sketch-store.mts';
import { drawingSortFileOf, readDrawingSort } from '../../server/drawing-sort.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-round-config-'));

describe('more directions on a worked-out change', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const part = 'foundations/colors';
  const sketch = 'foundations-colors';

  function colorsProject(t) {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-more-directions-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const partDir = join(designRoot, product, part);
    mkdirSync(partDir, { recursive: true });
    writeFileSync(
      join(partDir, DIRECTION_ENTRY),
      "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
    );
    writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
    assert.deepEqual(writePartNote({ designRoot, product, part, text: 'dunkler', write: writeFileMaking }), {
      ok: true,
    });
    return { project, designRoot, sketchFile: join(sketchDirOf(designRoot, product, sketch), 'sketch.json') };
  }

  function succeeds(project, ...args) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }

  function workedOutWithMoreVariantsNote(t) {
    const setup = colorsProject(t);
    succeeds(setup.project, 'edit', '--product', product, '--part', part);
    writeFileSync(setup.sketchFile, JSON.stringify({ ...readJson(setup.sketchFile), status: 'ready' }));
    assert.deepEqual(
      writeNote({
        designRoot: setup.designRoot,
        product,
        sketch,
        on: { direction: 'a' },
        text: 'finde ich unschön so mit dem dunkel blau. bitte mehr varianten',
        write: writeFileMaking,
      }),
      { ok: true },
    );
    return setup;
  }

  test('edit --way directions draws three directions even for a base-case part no other part uses', (t) => {
    const { project, sketchFile } = colorsProject(t);

    const output = succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'directions');

    assert.equal(readJson(sketchFile).mode, 'three-directions');
    assert.match(output, /Next: draw a, b, c /u);
  });

  test('edit --way directions draws three directions without an open part note', (t) => {
    const { project, designRoot, sketchFile } = colorsProject(t);
    for (const name of readdirSync(join(designRoot, product, 'comments')))
      rmSync(join(designRoot, product, 'comments', name));

    const output = succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'directions');

    assert.equal(readJson(sketchFile).mode, 'three-directions');
    assert.ok(existsSync(join(sketchFile, '..', 'c', DIRECTION_ENTRY)));
    assert.match(output, /Next: draw a, b, c /u);
  });

  test('a more-variants note alone on a worked-out change names no round until the user clicks Neue Runde', (t) => {
    const { project } = workedOutWithMoreVariantsNote(t);

    const open = succeeds(project, 'open', '--product', product);

    assert.doesNotMatch(open, / round --product /u);
    assert.match(open, new RegExp(`Notes on ${product}/${sketch} collected`, 'u'));
  });

  test("the click's round request with a more-variants note names round --directions, which widens r2", (t) => {
    const { project, designRoot, sketchFile } = workedOutWithMoreVariantsNote(t);
    assert.deepEqual(startRound({ designRoot, product, sketch, write: writeFileMaking }), { ok: true });

    assert.match(
      succeeds(project, 'open', '--product', product),
      new RegExp(`first run node \\S+ round --product ${product} --sketch ${sketch} --directions: it widens r2`, 'u'),
    );
    const output = succeeds(project, 'round', '--product', product, '--sketch', sketch, '--directions');

    assert.match(output, /Round r2: b from a, c from a, d from a\n/u);
    const json = readJson(sketchFile);
    assert.equal(json.mode, 'three-directions');
    assert.equal(json.direction, undefined);
    assert.ok(json.roundRequest);
  });

  test('round --directions turns the noted direction into b, c, d for the user to pick from', (t) => {
    const { project, sketchFile } = workedOutWithMoreVariantsNote(t);

    const output = succeeds(project, 'round', '--product', product, '--sketch', sketch, '--directions');

    assert.match(output, /Round r2: b from a, c from a, d from a\n/u);
    const json = readJson(sketchFile);
    assert.equal(json.mode, 'three-directions');
    assert.equal(json.wayOpen, undefined);
    assert.equal(json.direction, undefined);
    assert.match(
      succeeds(project, 'open', '--product', product),
      new RegExp(`Change ${product}/${sketch} mode three-directions: draw b, c, d as`, 'u'),
    );
  });

  test('round without --directions keeps a worked-out change in one direction', (t) => {
    const { project, sketchFile } = workedOutWithMoreVariantsNote(t);

    const output = succeeds(project, 'round', '--product', product, '--sketch', sketch);

    assert.match(output, /Round r2: b from a\n/u);
    assert.equal(readJson(sketchFile).mode, 'work-out');
  });

  test("wait does not wake for the agent's own edit of a part with a note", async (t) => {
    const { project } = colorsProject(t);
    succeeds(project, 'open');
    const wait = spawn(process.execPath, [
      script,
      'wait',
      '--project',
      project,
      '--product',
      product,
      '--timeout',
      '5',
    ]);
    t.after(() => wait.kill());
    let stderr = '';
    wait.stderr.setEncoding('utf8').on('data', (data) => (stderr += data));
    while (!stderr.includes('Waiting for new round requests or notes.')) await once(wait.stderr, 'data');
    succeeds(project, 'edit', '--product', product, '--part', part);

    const [status] = await once(wait, 'close');
    assert.equal(status, 2, stderr);
  });

  test('edit leaves direction a an untouched copy: no "zeichnet a" until a real stroke', async (t) => {
    const { project, designRoot, sketchFile } = colorsProject(t);
    succeeds(project, 'edit', '--product', product, '--part', part);
    const sketchDir = join(sketchFile, '..');
    const entry = join(sketchDir, 'a', DIRECTION_ENTRY);
    assert.equal(readJson(sketchFile).variantInfo.a.copyHash, partHashOf(join(sketchDir, 'a')));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know(product, sketch, sketchFile);
    const stepsOf = () => progress.stateOf(product, sketch).steps;

    await progress.changed(entry);
    assert.deepEqual(stepsOf(), []);

    writeFileSync(
      entry,
      "@Component({ selector: 'et-colors', template: '<p>Dunkler</p>' })\nexport default class Colors {}\n",
    );
    await progress.changed(entry);
    assert.deepEqual(stepsOf(), ['zeichnet a']);
  });
});

describe('rounds on a worked-out change', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const part = 'foundations/colors';
  const sketch = 'foundations-colors';
  const write = writeFileMaking;

  function succeeds(project, ...args) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }

  function workedOutChange(t) {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-work-out-round-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const partDir = join(designRoot, product, part);
    mkdirSync(partDir, { recursive: true });
    writeFileSync(
      join(partDir, DIRECTION_ENTRY),
      "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
    );
    writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
    assert.deepEqual(writePartNote({ designRoot, product, part, text: 'dunkler', write }), { ok: true });
    succeeds(project, 'edit', '--product', product, '--part', part);
    const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    assert.equal(readJson(sketchFile).mode, 'work-out');
    return { project, designRoot, sketchFile };
  }

  test('a second round while one is open is refused and adds no round', (t) => {
    const { designRoot, sketchFile } = workedOutChange(t);

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'heller', write }), { ok: true });
    assert.equal(startRound({ designRoot, product, sketch, note: 'noch heller', write }).ok, false);
    assert.deepEqual(
      readJson(sketchFile).rounds.map(({ key }) => key),
      ['r1', 'r2'],
    );
  });

  test('a round note on a worked-out change opens its directions for a pick', (t) => {
    const { designRoot, sketchFile } = workedOutChange(t);

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alles zu dunkel', write }), { ok: true });

    const json = readJson(sketchFile);
    assert.deepEqual(
      Object.keys(json.variantInfo).filter((key) => json.variantInfo[key].round === 'r2'),
      ['b', 'c', 'd'],
    );
    assert.equal(json.mode, 'three-directions');
  });

  test('open names the new round direction of a worked-out change, not a', (t) => {
    const { project, designRoot } = workedOutChange(t);
    assert.deepEqual(writeNote({ designRoot, product, sketch, on: { direction: 'a' }, text: 'kleiner', write }), {
      ok: true,
    });
    assert.deepEqual(startRound({ designRoot, product, sketch, write }), { ok: true });

    const open = succeeds(project, 'open', '--product', product);

    assert.doesNotMatch(open, /direction a in /u);
    assert.match(open, new RegExp(`direction b in \\S*${sketch}/b\\b`, 'u'));
  });

  test('a part note on a merged part with an open change is a note of that change', (t) => {
    const { project, designRoot } = workedOutChange(t);

    assert.deepEqual(writePartNote({ designRoot, product, part, text: 'noch runder', write }), { ok: true });

    const open = succeeds(project, 'open', '--product', product);
    assert.match(open, /noch runder/u);
    assert.doesNotMatch(open, /edit --product tomflix --part foundations\/colors/u);
  });
});

describe('round after combine', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
  const product = 'tomflix';
  const sketch = 'pages-start';
  const write = writeFileMaking;

  /** @param {string} project */
  const waitOnce = (project) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
      cwd: project,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(status, 0, stderr);
    return stdout;
  };

  test('next round after combine with mode work-out draws one direction', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-combine-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const file = join(dir, 'sketch.json');
    const json = () => JSON.parse(readFileSync(file, 'utf8'));
    write(
      file,
      JSON.stringify({
        target: 'pages/start',
        status: 'in progress',
        brief: 'Die Startseite',
        rounds: [{ key: 'r1' }, { key: 'r2' }],
        variantInfo: { g: { round: 'r1' }, h: { round: 'r1' }, j: { round: 'r2', from: 'g' } },
      }),
    );
    for (const key of ['g', 'h', 'j'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-start-${key}`));

    assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'j', width: 'desktop', write }), {
      ok: true,
    });
    assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'h', width: 'phone', write }), {
      ok: true,
    });
    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });
    write(file, JSON.stringify({ ...json(), roundRequest: undefined }));
    assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch, mode: 'work-out', write }), { ok: true });

    assert.ok(
      waitOnce(project).includes(
        `Page ${product}/${sketch} mode work-out: work out only the combined direction a in ${join(dir, 'a')}, ` +
          'one page for every width with container queries; draw no other direction.',
      ),
    );

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Mehr Luft', write }), { ok: true });
    const next = json();
    assert.deepEqual(
      Object.entries(next.variantInfo)
        .filter(([, info]) => info.round === 'r4')
        .map(([key, info]) => [key, info.from]),
      [['b', 'a']],
    );
    assert.equal(next.direction?.variant, 'b');

    const request = waitOnce(project)
      .split('\n')
      .find((line) => line.startsWith('Round request '));
    assert.ok(
      request?.includes(
        `Work out ${product}/${sketch} r4: draw only direction b, a copy of the combined a; draw no other direction.`,
      ),
      request,
    );
  });
});

describe('sort of old page drawings', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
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
      waiting.includes(
        `Change ${product}/${sketch} mode work-out waits for its open sub-sketches components/filter-bar`,
      ),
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
});
