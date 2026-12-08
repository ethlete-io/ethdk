import { transformAngularFileSync } from '@oxc-angular/vite/api';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
  designRootOf,
  mergeSketch,
  notesDirOf,
  notesOf,
  readJson,
  pickDirection,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../server/sketch-actions.mts';
import { productThemeTokenLines, themeCssModuleOf, themeVarsOf } from '../server/product-theme.mts';
import { tokenProblemsOf } from '../server/sketch-ready.mts';
import { sketchProgress } from '../server/sketch-progress.mts';
import { DIRECTION_ENTRY, readDesign } from '../server/sketch-store.mts';

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const sketch = 'elements-kopfleiste';

function copyProject(t) {
  const project = mkdtempSync(join(tmpdir(), 'studio-sketch-agent-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });

  const designRoot = designRootOf(project);
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  return { project, designRoot, sketchFile };
}

test('theme token guidance groups the colors emitted by the merged theme', async (t) => {
  const { project, designRoot } = copyProject(t);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  const source = readFileSync(
    join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY),
    'utf8',
  );
  writeFileSync(
    join(theme, DIRECTION_ENTRY),
    source.replace("border: rgb('Surface 3'),", "border: rgb('Surface 3'), tint: rgb('Surface 2'),"),
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/palette': { variant: 'a' } }));
  const workspace = fileURLToPath(new URL('../../..', import.meta.url));
  const themeCssModule = themeCssModuleOf(project, workspace);

  const lines = await productThemeTokenLines({ designRoot, product, themeCssModule });
  assert.deepEqual(lines, [
    'Background: --et-surface-background, --et-surface-next-background',
    'Text: --et-surface-text, --et-surface-text-muted, --et-surface-text-subtle',
    'Border: --et-surface-border',
    'Interaction (mix only, e.g. color-mix 12-20%): --et-surface-tint',
    'Accent: --et-tone-fill, --et-tone-on-fill, --et-tone-text',
  ]);
  const colorMix = 'styles: `:host { background: color-mix(in srgb, var(--et-surface-tint) 12%, transparent); }`';
  assert.deepEqual(tokenProblemsOf(colorMix, await themeVarsOf(themeCssModule)), {
    undefinedVars: [],
    channelVars: [],
  });
});

test('every theme token create lists passes ready, for the workspace and a published core', async (t) => {
  const { project, designRoot } = copyProject(t);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  writeFileSync(
    join(theme, DIRECTION_ENTRY),
    readFileSync(join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/palette': { variant: 'a' } }));
  const modules = [
    themeCssModuleOf(project, fileURLToPath(new URL('../../..', import.meta.url))),
    fileURLToPath(new URL('./fixtures/core-next-72-theme-css.mjs', import.meta.url)),
  ];

  for (const themeCssModule of modules) {
    const lines = await productThemeTokenLines({ designRoot, product, themeCssModule });
    const listed = lines
      .flatMap((line) => line.slice(line.indexOf(': ') + 2).split(', '))
      .filter((x) => x.startsWith('--'));
    const accepted = await themeVarsOf(themeCssModule);

    assert.deepEqual(
      lines.map((line) => line.slice(0, line.indexOf(':'))).slice(0, 3),
      ['Background', 'Text', 'Border'],
      themeCssModule,
    );
    for (const token of listed)
      assert.deepEqual(
        tokenProblemsOf(`styles: \`:host { color: var(${token}); }\``, accepted),
        {
          undefinedVars: [],
          channelVars: [],
        },
        `${token} from ${themeCssModule}`,
      );
  }
});

function run(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  return result;
}

function succeeds(project, ...args) {
  const { status, stderr, stdout } = run(project, ...args);
  assert.equal(status, 0, stderr);
  assert.match(stdout.trimEnd().split('\n').at(-1), /^Next: /u);
  return stdout;
}

function addNote(designRoot, on, text, identity = { product, sketch }) {
  const previous = new Set(notesOf(designRoot, identity.product).map(({ id }) => id));
  assert.deepEqual(writeNote({ designRoot, ...identity, on, text, write: writeFileMaking }), { ok: true });
  return notesOf(designRoot, identity.product).find(({ id }) => !previous.has(id)).id;
}

function requestRound(designRoot) {
  assert.deepEqual(startRound({ designRoot, product, sketch, write: writeFileMaking }), { ok: true });
}

function backgroundWait(t, project) {
  const child = spawn(process.execPath, [script, 'wait', '--project', project, '--product', product, '--timeout', '5']);
  t.after(() => child.kill());
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');

  let stdout = '';
  let stderr = '';
  let ready;
  const watching = new Promise((resolve) => {
    ready = resolve;
  });
  child.stdout.on('data', (data) => {
    stdout += data;
    if (stdout.includes('Waiting for new round requests or notes.\n')) ready();
  });
  child.stderr.on('data', (data) => (stderr += data));

  const closed = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (status) => {
      ready();
      resolve({ status, stdout, stderr });
    });
  });
  return { watching, closed };
}

test('Studio lists only sketches in the v2 layout', (t) => {
  const { project } = copyProject(t);

  const ids = readDesign(project)
    .sketches.filter((summary) => summary.product === product)
    .map(({ id }) => id);

  assert.ok(ids.includes('foundations-farben'));
  assert.ok(!ids.includes('pages-overview'));
});

test('--help describes the complete agent loop', (t) => {
  const { project } = copyProject(t);
  const output = succeeds(project, '--help');
  for (const phrase of [
    'create',
    'template and styles',
    'wait in the background',
    'run open',
    'addressed --round',
    'run describe',
  ]) {
    assert.ok(output.includes(phrase), phrase);
  }
  for (const layer of ['foundations', 'components', 'elements', 'pages']) {
    assert.ok(output.includes(layer), layer);
  }
  assert.match(output.split('\n').slice(0, 5).join('\n'), /create --product \S+ --layer \S+ --name \S+/u);
});

test('create and --help point only at merged parts, never at older design material', (t) => {
  const { project, designRoot } = copyProject(t);
  writeFileSync(join(designRoot, `${product}-exploration.md`), '# Exploration\n');
  const farben = join(sketchDirOf(designRoot, product, 'foundations-farben'), 'sketch.json');
  writeFileSync(farben, JSON.stringify({ ...readJson(farben), status: 'ready' }));

  const help = succeeds(project, '--help');
  assert.match(help, /only design input is the user's request and the merged parts/u);
  assert.match(help, /no \*-exploration\.md/u);
  assert.match(help, /no folder outside the project/u);

  const created = succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'logo');
  assert.match(created, /No merged parts yet: draw from the request alone\./u);
  for (const older of ['foundations-farben', 'pages-overview', 'exploration'])
    assert.ok(!created.includes(older), older);
  assert.match(
    created,
    /^Theme tokens: none available\. No merged part exports themes: create foundations\/colors first and export colorThemes: ColorTheme\[\] and surfaceThemes: SurfaceTheme\[\] .*Tom merges it, then tokens appear\.$/mu,
  );
  assert.match(created, /^Web fonts: none\. A new font file goes in .*\/tomflix\/assets\/fonts\/, named /mu);
  assert.match(created, /lookup --product tomflix button input <part>\.\.\.; the SDK button and input are et-button/u);
  assert.doesNotMatch(created, /draw whole pages first/u);

  const fonts = join(designRoot, product, 'assets', 'fonts');
  mkdirSync(fonts, { recursive: true });
  for (const file of ['manrope-400-normal.woff2', 'eb-garamond-500-italic.woff2']) writeFileSync(join(fonts, file), '');
  const page = succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'watchlist');
  assert.match(page, /^Web fonts: Eb Garamond, Manrope \(use them by family name in font-family\)\./mu);
  assert.match(
    page,
    /^Order: draw whole pages first; header, footer and other parts become sub-sketches after Tom picks a direction\.$/mu,
  );
});

test('create publishes three empty directions readable by Studio and compilable by Oxc', (t) => {
  const { project, designRoot } = copyProject(t);
  const id = 'elements-agent-demo';
  const output = succeeds(
    tmpdir(),
    'create',
    '--project',
    project,
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'agent-demo',
  );
  assert.match(output, /Created tomflix\/elements-agent-demo r1/u);
  assert.match(output, /Do not open any other file under \.ethlete\/design or outside the project/u);

  const created = readDesign(project).sketches.find((summary) => summary.id === id);
  assert.equal(created.target, 'elements/agent-demo');
  assert.equal(created.status, 'in progress');
  assert.deepEqual(created.rounds, [{ key: 'r1', title: 'Runde 1' }]);
  assert.deepEqual(
    created.directions,
    ['a', 'b', 'c'].map((key) => ({
      key,
      round: 'r1',
      note: '',
      description: null,
      cost: null,
      entry: join(sketchDirOf(designRoot, product, id), key, DIRECTION_ENTRY),
      revision: 0,
      themes: [],
    })),
  );

  for (const { entry } of created.directions) {
    const source = readFileSync(entry, 'utf8');
    assert.match(source, /template: ``/u);
    assert.match(source, /styles: ``/u);
    assert.doesNotMatch(source, /encapsulation/u);
    assert.match(source, /export default class/u);
    assert.doesNotMatch(source, /standalone:/u);
    assert.deepEqual(
      [...source.matchAll(/ from '([^']+)'/gu)].map((match) => match[1]),
      ['@angular/core', '@ethlete/components'],
    );
    const compiled = transformAngularFileSync(source, entry);
    assert.deepEqual(compiled.errors, []);
    assert.deepEqual(compiled.warnings, []);
    assert.match(compiled.code, /ɵɵdefineComponent/u);
  }
});

test('create accepts custom directions and refuses an existing sketch without changing it', (t) => {
  const { project, sketchFile } = copyProject(t);
  const original = readFileSync(sketchFile, 'utf8');
  const args = ['create', '--product', product, '--directions', 'b,e'];

  const refused = run(project, ...args, '--layer', 'elements', '--name', 'kopfleiste');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /already exists/u);
  assert.equal(readFileSync(sketchFile, 'utf8'), original);

  const id = 'elements-custom-directions';
  succeeds(project, ...args, '--layer', 'elements', '--name', 'custom-directions');
  const custom = readDesign(project).sketches.find((summary) => summary.id === id);
  assert.deepEqual(
    custom.directions.map(({ key }) => key),
    ['b', 'e'],
  );
});

test('create lists the layer and refuses a second open sketch for the same target', (t) => {
  const { project, designRoot } = copyProject(t);
  const openDir = sketchDirOf(designRoot, product, 'elements-alte-suche');
  mkdirSync(openDir, { recursive: true });
  writeFileSync(join(openDir, 'sketch.json'), JSON.stringify({ target: 'elements/suchleiste', status: 'in progress' }));

  const refused = run(project, 'create', '--product', product, '--layer', 'elements', '--name', 'suchleiste');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /tomflix\/elements-alte-suche already exists and is open for elements\/suchleiste/u);
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'elements-suchleiste')), false);

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'fussleiste');
  assert.match(created, /Merged elements parts: none\./u);
  assert.match(
    created,
    /Parts in progress in elements \(open sketches, not a reference\): elements\/header, elements\/suchleiste\./u,
  );
  assert.doesNotMatch(created, /alte-suche/u);
});

test('create derives the folder and target from layer and name', (t) => {
  const { project } = copyProject(t);
  succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'spacing');
  const created = readDesign(project).sketches.find((summary) => summary.id === 'foundations-spacing');
  assert.equal(created.target, 'foundations/spacing');
});

test('create refuses --sketch, --target, an unknown layer and a bad name', (t) => {
  const { project } = copyProject(t);
  const base = ['create', '--product', product];
  const old = run(project, ...base, '--sketch', 'suchleiste', '--target', 'elements/suchleiste');
  assert.equal(old.status, 1);
  assert.match(old.stderr, /--layer.*--name/u);
  const layer = run(project, ...base, '--layer', 'widgets', '--name', 'x');
  assert.equal(layer.status, 1);
  assert.match(layer.stderr, /--layer needs one of foundations, components, elements, pages/u);
  const name = run(project, ...base, '--layer', 'elements', '--name', 'Bad_Name');
  assert.equal(name.status, 1);
  assert.match(name.stderr, /kebab-case/u);
  assert.equal(
    readDesign(project).sketches.some(({ id }) => id === 'suchleiste' || id === 'elements-Bad_Name'),
    false,
  );
});

test('wait --once returns 2 without work and 0 with an open note, without blocking', (t) => {
  const { project, designRoot } = copyProject(t);
  const started = Date.now();
  const none = run(project, 'wait', '--once');
  assert.equal(none.status, 2, none.stderr);
  assert.match(none.stdout, /No open round requests or notes\./u);

  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const some = run(project, 'wait', '--once');
  assert.equal(some.status, 0, some.stderr);
  assert.ok(some.stdout.includes(`Note tomflix/${sketch} r1 ${id} direction a "Mehr Platz"`), some.stdout);
  assert.ok(Date.now() - started < 4000);
});

test('open lists requests and direction or round notes on single lines and filters by product', (t) => {
  const { project, designRoot } = copyProject(t);
  const directionNote = addNote(designRoot, { direction: 'a' }, 'Größere Suche\nMehr Platz');
  const roundNote = addNote(designRoot, { round: 'r1' }, 'Mehr Abstand');
  const otherNote = addNote(designRoot, { direction: 'a' }, 'Größeres Bild', {
    product: 'farn',
    sketch: 'components-plant-card',
  });
  requestRound(designRoot);

  const output = succeeds(project, 'open');
  const lines = output.trimEnd().split('\n');
  assert.equal(lines.length, 6);
  assert.ok(lines.includes(`Note tomflix/${sketch} r1 ${directionNote} direction a "Größere Suche\\nMehr Platz"`));
  assert.ok(lines.includes(`Note tomflix/${sketch} r1 ${roundNote} direction - "Mehr Abstand"`));
  assert.ok(lines.includes(`Note farn/components-plant-card r1 ${otherNote} direction a "Größeres Bild"`));
  const request = lines.find((line) => line.startsWith('Round request '));
  assert.ok(
    request.startsWith(`Round request tomflix/${sketch} r2 directions d from a, e from a, f from a notes `),
    request,
  );
  assert.ok(request.includes(`${directionNote} "Größere Suche\\nMehr Platz"`), request);
  assert.ok(request.includes(`${roundNote} "Mehr Abstand"`), request);
  assert.doesNotMatch(succeeds(project, 'open', '--product', product), /farn/u);
});

test('wait wakes for a note in a newly created comments directory', async (t) => {
  const { project, designRoot } = copyProject(t);
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz für die Suche');

  const { status, stdout, stderr } = await closed;
  assert.equal(status, 0, stderr || stdout);
  const expected = `Note tomflix/${sketch} r1 ${id} direction a "Mehr Platz für die Suche"`;
  assert.ok(stdout.split('\n').includes(expected), stdout);
  assert.ok(succeeds(project, 'open').split('\n').includes(expected));
});

test('wait wakes for a new round request without repeating the preexisting note', async (t) => {
  const { project, designRoot } = copyProject(t);
  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  requestRound(designRoot);

  const { status, stdout, stderr } = await closed;
  assert.equal(status, 0, stderr || stdout);
  assert.ok(
    stdout
      .split('\n')
      .includes(`Round request tomflix/${sketch} r2 directions d from a, e from a, f from a notes ${id} "Mehr Platz"`),
    stdout,
  );
  assert.doesNotMatch(stdout, /^Note /mu);

  const merge = backgroundWait(t, project);
  await merge.watching;
  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'd' }), { ok: true });
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const merged = await merge.closed;
  assert.equal(merged.status, 0, merged.stderr || merged.stdout);
  assert.ok(merged.stdout.split('\n').includes('Merged tomflix/elements-header from direction d (r2)'), merged.stdout);
  assert.match(
    run(project, 'lookup', '--product', product, 'header').stdout,
    /^header: merged elements\/header \(from direction d, r2\)/mu,
  );
});

test('wait exits 2 on timeout when only preexisting work is open', (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  requestRound(designRoot);
  const { status, stdout, stderr } = run(project, 'wait', '--timeout', '0.1');
  assert.equal(status, 2, stderr);
  assert.match(stdout, /Timed out waiting for new work.\nNext: /u);
  assert.doesNotMatch(stdout, /^(Round request|Note) /mu);
});

test('addressed marks a note, then acknowledges the requested round and its notes', async (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  const note = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const noteFile = (id) => join(notesDirOf(designRoot, product), `${id}.json`);
  const original = readJson(noteFile(note));
  const args = ['addressed', '--product', product, '--sketch', sketch];

  assert.match(succeeds(project, ...args, '--note', note), /Addressed .* note/u);
  const { addressed, ...stored } = readJson(noteFile(note));
  assert.deepEqual(stored, original);
  assert.deepEqual(addressed, { by: 'agent', reason: 'note', addressedAt: addressed.addressedAt });
  assert.ok(Number.isFinite(Date.parse(addressed.addressedAt)));
  assert.match(succeeds(project, 'open'), /^No open round requests or notes./u);

  const feedback = addNote(designRoot, { direction: 'b' }, 'Mehr Abstand');
  requestRound(designRoot);
  const unrelated = addNote(designRoot, { direction: 'c' }, 'Anderer Punkt');
  const request = readJson(sketchFile);
  const progress = sketchProgress({ designRoot, compiles: async () => true });
  progress.know(product, sketch, sketchFile);
  assert.equal(run(project, ...args, '--round', 'r1').status, 1);
  assert.deepEqual(readJson(sketchFile), request);

  assert.match(succeeds(project, ...args, '--round', 'r2'), /Addressed .* round r2/u);
  const roundAddressed = readJson(noteFile(feedback)).addressed;
  assert.deepEqual(roundAddressed, {
    by: 'agent',
    reason: 'round',
    addressedAt: roundAddressed.addressedAt,
    round: 'r2',
  });
  assert.ok(Number.isFinite(Date.parse(roundAddressed.addressedAt)));
  delete request.roundRequest;
  assert.deepEqual(readJson(sketchFile), request);
  assert.match(succeeds(project, 'open'), new RegExp(`^Note .* ${unrelated} direction c`, 'mu'));
  await progress.changed(noteFile(feedback));
  assert.ok(progress.stateOf(product, sketch).steps.includes('baut Feedback ein'));
});

test('a new round copies a direction with its selector renamed and its classes kept', (t) => {
  const { designRoot, sketchFile } = copyProject(t);
  const dir = sketchDirOf(designRoot, product, sketch);
  const entry = (key) => join(dir, key, DIRECTION_ENTRY);
  writeFileMaking(
    entry('a'),
    readFileSync(entry('a'), 'utf8').replace(/template: `[^`]*`/u, 'template: `<p class="kopf-a lead-a">a</p>`'),
  );
  addNote(designRoot, { direction: 'a' }, 'Kleiner');
  requestRound(designRoot);

  const [key] = Object.entries(readJson(sketchFile).variantInfo).find(([, info]) => info.round === 'r2');
  const copy = readFileSync(entry(key), 'utf8');
  assert.match(copy, new RegExp(`selector: '[\\w-]+-${key}'`, 'u'));
  assert.match(copy, /class="kopf-a lead-a"/u);
});

test('ready refuses a red direction and hardcoded colours, then marks the sketch ready', (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'ready-demo',
    '--directions',
    'a,b',
  );
  const id = 'elements-ready-demo';
  const sketchDir = sketchDirOf(designRoot, product, id);
  const sketchFile = join(sketchDir, 'sketch.json');
  const fill = (key, template, styles) => {
    const entry = join(sketchDir, key, DIRECTION_ENTRY);
    const source = readFileSync(entry, 'utf8')
      .replace(/template: `[^`]*`/u, `template: \`${template}\``)
      .replace(/styles: `[^`]*`/u, `styles: \`${styles}\``);
    writeFileMaking(entry, source);
  };
  const args = ['ready', '--product', product, '--sketch', `${product}/${id}`];

  const undescribed = run(project, ...args);
  assert.equal(undescribed.status, 1);
  assert.match(undescribed.stderr, /^Direction a, b has no description and cost\./mu);
  succeeds(
    project,
    'describe',
    '--product',
    product,
    '--sketch',
    id,
    '--direction',
    'a',
    '--description',
    'Eine Zeile.',
    '--cost',
    'klein',
  );
  assert.match(run(project, ...args).stderr, /^Direction b has no description/mu);
  const twoLines = run(
    project,
    'describe',
    '--product',
    product,
    '--sketch',
    id,
    '--direction',
    'b',
    '--description',
    'eins\nzwei',
    '--cost',
    'klein',
  );
  assert.equal(twoLines.status, 1);
  succeeds(
    project,
    'describe',
    '--product',
    product,
    '--sketch',
    id,
    '--direction',
    'b',
    '--description',
    'Noch eine.',
    '--cost',
    'mittel',
  );
  assert.deepEqual(
    readDesign(project)
      .sketches.find((summary) => summary.id === id)
      .directions.map(({ description, cost }) => [description, cost]),
    [
      ['Eine Zeile.', 'klein'],
      ['Noch eine.', 'mittel'],
    ],
  );

  fill('a', '<div class="a">@if (open) {</div>', '.a { color: var(--x); }');
  fill('b', '<div class="b"></div>', '.b { color: #e50914; background: rgb(1 2 3); }');
  const red = run(project, ...args);
  assert.equal(red.status, 1);
  assert.match(red.stderr, /^Richtung a lässt sich nicht übersetzen\./mu);
  assert.equal(readJson(sketchFile).status, 'in progress');

  fill('a', '<div class="a"></div>', '');
  const colours = run(project, ...args);
  assert.equal(colours.status, 1);
  assert.match(colours.stderr, /^Richtung b: feste Farben #e50914, rgb\(1 2 3\) - nimm Theme-Tokens\./mu);
  assert.equal(readJson(sketchFile).status, 'in progress');

  fill('b', '<div class="b"></div>', '.b { color: var(--x, #fff); }');
  const entryB = join(sketchDir, 'b', DIRECTION_ENTRY);
  const drawnB = readFileSync(entryB, 'utf8');
  writeFileMaking(entryB, drawnB.replace(/\{\}\s*$/u, "{\n  count: number = 'eins';\n}\n"));
  const typeError = run(project, ...args);
  assert.equal(typeError.status, 1);
  assert.match(typeError.stderr, /^Richtung b: Typfehler in Zeile \d+: .*'string'.*'number'/mu);
  assert.equal(readJson(sketchFile).status, 'in progress');

  writeFileMaking(entryB, drawnB);
  assert.match(succeeds(project, ...args), /Marked tomflix\/elements-ready-demo ready/u);
  assert.equal(readJson(sketchFile).status, 'ready');
  assert.equal(readDesign(project).sketches.find((summary) => summary.id === id).status, 'ready');
});

test('the agent starts the next round from the one noted direction and wait names the command', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  addNote(designRoot, { direction: 'b' }, 'Auf b nochmal iterieren');

  const named = succeeds(project, 'open', '--product', product)
    .split('\n')
    .find((line) => line.startsWith('Start round '));
  assert.ok(named?.includes(`round --product ${product} --sketch ${sketch}`), named);

  const command = named.slice(named.indexOf('node ') + 5).split(' ');
  const { status, stderr, stdout } = run(project, ...command.slice(1));
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Round r2: d from b, e from b, f from b\n/u);
  assert.deepEqual(
    Object.entries(readJson(sketchFile).variantInfo)
      .filter(([, info]) => info.round === 'r2')
      .map(([key, info]) => [key, info.from]),
    [
      ['d', 'b'],
      ['e', 'b'],
      ['f', 'b'],
    ],
  );
});

test('a round note names no direction: --from picks the source, and a direction note narrows it', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  addNote(designRoot, { round: 'r1' }, 'lass auf b nochmal iterieren');
  assert.match(succeeds(project, 'open', '--product', product), /Start round .* --from <directions the note names>/u);
  assert.equal(run(project, 'round', '--product', product, '--sketch', sketch, '--from', 'z').status, 1);
  succeeds(project, 'round', '--product', product, '--sketch', sketch, '--from', 'b');
  assert.deepEqual(
    Object.values(readJson(sketchFile).variantInfo)
      .filter((info) => info.round === 'r2')
      .map((info) => info.from),
    ['b', 'b', 'b'],
  );
});

test('round --note starts a round with no open note and keeps the text as the round note', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  const round = (...extra) => run(project, 'round', '--product', product, '--sketch', sketch, '--from', 'b', ...extra);
  const refused = round();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Eine neue Runde braucht eine Notiz\./u);

  const started = round('--note', 'Noch eine Runde auf b, ruhiger.');
  assert.equal(started.status, 0, started.stderr);
  assert.match(started.stdout, /Round r2: d from b, e from b, f from b\n/u);
  const json = readJson(sketchFile);
  const [requested] = json.roundRequest.comments;
  const note = notesOf(designRoot, product).find(({ id }) => id === requested)?.note;
  assert.equal(note?.text, 'Noch eine Runde auf b, ruhiger.');
  assert.equal(note?.sketch?.round, 'r1');
  assert.ok(
    readDesign(project)
      .sketches.find((entry) => entry.id === sketch)
      .notes.some((entry) => entry.round === 'r1'),
  );
  assert.match(succeeds(project, '--help'), /round --product <p> --sketch <id> \[--from a,b\] \[--note "<text>"\]/u);
});

test('edit opens a one-direction edit sketch of a merged part; its merge lists the named piece', (t) => {
  const { project, designRoot } = copyProject(t);
  const partDir = join(designRoot, product, 'foundations', 'logo');
  const mark = '<svg><path d="M0 0h46l18 18v6H44v76H20V24H0z" /></svg>';
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    `@Component({ selector: 'et-logo-d', template: \`<h2>Logo</h2>${mark}\` })\nexport default class DirectionComponent {}\n`,
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/logo': { variant: 'd' } }));

  const boardOnly = succeeds(project, 'create', '--product', product, '--layer', 'components', '--name', 'card');
  assert.doesNotMatch(boardOnly, /named component class/u);
  assert.match(
    boardOnly,
    /foundations\/logo has no named piece, nothing to import: .*run edit --product tomflix --part foundations\/logo/u,
  );
  assert.equal(run(project, 'edit', '--product', product, '--part', 'foundations/colors').status, 1);

  const edited = succeeds(project, 'edit', '--product', product, '--part', 'foundations/logo');
  assert.match(edited, /export its reusable piece as a named component class beside the board/u);
  assert.equal(run(project, 'edit', '--product', product, '--part', 'foundations/logo').status, 1);

  const editSketch = 'foundations-logo';
  const editDir = sketchDirOf(designRoot, product, editSketch);
  const studio = readDesign(project).sketches.find((summary) => summary.id === editSketch);
  assert.equal(studio.target, 'foundations/logo');
  assert.deepEqual(readJson(join(editDir, 'sketch.json')).variantInfo, { a: { round: 'r1', note: '' } });
  assert.equal(
    readFileSync(join(editDir, 'a', DIRECTION_ENTRY), 'utf8'),
    readFileSync(join(partDir, DIRECTION_ENTRY), 'utf8').replace('et-logo-d', 'et-variant-tomflix-foundations-logo-a'),
  );

  writeFileSync(
    join(editDir, 'a', DIRECTION_ENTRY),
    `@Component({ selector: 'et-logo-mark', template: \`${mark}\` })\nexport class LogoMark {}\n` +
      "@Component({ selector: 'et-logo-d', imports: [LogoMark], template: `<h2>Logo</h2><et-logo-mark />` })\n" +
      'export default class DirectionComponent {}\n',
  );
  const identity = { designRoot, product, sketch: editSketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'a' }), { ok: true });
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'footer');
  assert.match(
    created,
    /tomflix\/foundations\/logo LogoMark: import \{ LogoMark \} from '@design\/foundations\/logo'; imports: \[LogoMark\]; <et-logo-mark \/>/u,
  );
  assert.doesNotMatch(created, /import FoundationsLogoPart from/u);
  assert.doesNotMatch(created, /has no named piece/u);
  assert.match(succeeds(project, '--help'), /edit --product <p> --part <layer>\/<name>/u);
});

test('a second edit of a merged part: the copy gets its own selector and the hand-out names the describe ready asks for', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'components/film-card';
  const partDir = join(designRoot, product, part);
  const mergedSelector = 'et-variant-tomflix-components-film-card-a';
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    `@Component({ selector: '${mergedSelector}', template: '<h3>Film</h3>' })\nexport default class FilmCard {}\n`,
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  const write = writeFileMaking;
  assert.deepEqual(writePartNote({ designRoot, product, part, text: 'Der Titel wird fett.', write }), { ok: true });

  const editSketch = 'components-film-card';
  succeeds(project, 'edit', '--product', product, '--part', part);
  const copy = readFileSync(join(sketchDirOf(designRoot, product, editSketch), 'a', DIRECTION_ENTRY), 'utf8');
  const copySelector = /selector: '([^']+)'/u.exec(copy)?.[1];
  assert.notEqual(copySelector, mergedSelector);
  assert.equal(copySelector, 'et-variant-tomflix-components-film-card-edit-a');

  const identity = { designRoot, product, sketch: editSketch, write };
  assert.deepEqual(chooseSubSketchMode({ ...identity, mode: 'work-out' }), { ok: true });
  const handOut = () =>
    succeeds(project, 'open', '--product', product)
      .split('\n')
      .find((line) => line.startsWith(`Change ${product}/${editSketch} mode work-out`));
  const ready = run(project, 'ready', '--product', product, '--sketch', editSketch);
  assert.equal(ready.status, 1);
  assert.match(ready.stderr, /Direction a has no description and cost/u);
  assert.match(
    handOut(),
    /Then run for a: describe --product tomflix --sketch components-film-card --direction <key> .*; then run ready --product tomflix --sketch components-film-card\.$/u,
  );

  succeeds(
    project,
    'describe',
    '--product',
    product,
    '--sketch',
    editSketch,
    '--direction',
    'a',
    '--description',
    'Fett',
    '--cost',
    'Eine Zeile',
  );
  assert.match(handOut(), /Then run ready --product tomflix --sketch components-film-card\.$/u);
  assert.doesNotMatch(handOut(), /describe --product/u);
});

test('three directions on a ready edit sketch put it back in progress and wait hands out the mode', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/colors';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  const editSketch = 'foundations-colors';
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, editSketch), 'sketch.json');
  writeFileSync(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));

  const identity = { designRoot, product, sketch: editSketch, write: writeFileMaking };
  assert.deepEqual(chooseSubSketchMode({ ...identity, mode: 'three-directions' }), { ok: true });

  assert.equal(readJson(sketchFile).status, 'in progress');
  const summary = readDesign(project).sketches.find((entry) => entry.id === editSketch);
  assert.ok(!summary.progress.includes('fertig, wartet auf dich'), summary.progress.join());
  assert.match(
    succeeds(project, 'open', '--product', product),
    /Change tomflix\/foundations-colors mode three-directions: draw a, b, c/u,
  );
});

test('a sub-sketch starts in the look of the parent pick; Tom chooses its mode once', (t) => {
  const { project, designRoot } = copyProject(t);
  const child = (name) => ['create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch];
  const unpicked = run(project, ...child('play-button'));
  assert.equal(unpicked.status, 1);
  assert.match(unpicked.stderr, /Tom picks a parent direction first/u);
  assert.equal(run(project, ...child('play-button').slice(0, -1), 'elements-missing').status, 1);
  assert.equal(run(project, ...child('play-button'), '--directions', 'a,b').status, 1);

  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  assert.match(succeeds(project, ...child('play-button')), /Erst 3 Richtungen/u);
  succeeds(project, ...child('watchlist-button'));

  const parentSource = readFileSync(join(sketchDirOf(designRoot, product, sketch), 'b', DIRECTION_ENTRY), 'utf8');
  const parentStyles = /styles:\s*`([^`]*)`/u.exec(parentSource)[1];
  const entry = (name, key) => readFileSync(join(sketchDirOf(designRoot, product, name), key, DIRECTION_ENTRY), 'utf8');
  const json = (name) => readJson(join(sketchDirOf(designRoot, product, name), 'sketch.json'));
  assert.ok(parentStyles.trim());
  assert.deepEqual(json('elements-play-button').parent, { sketch, direction: 'b' });
  assert.equal(json('elements-play-button').mode, undefined);
  assert.deepEqual(Object.keys(json('elements-play-button').variantInfo), ['a']);
  assert.equal(
    entry('elements-play-button', 'a'),
    parentSource.replaceAll('et-variant-kopfleiste-b', 'et-variant-tomflix-elements-play-button-a'),
  );
  assert.match(entry('elements-play-button', 'a'), /selector: 'et-variant-tomflix-elements-play-button-a'/u);

  const choose = (name, mode) => chooseSubSketchMode({ designRoot, product, sketch: name, mode, write });
  assert.equal(choose(sketch, 'work-out').ok, false);
  assert.equal(choose('elements-play-button', 'later').ok, false);
  assert.deepEqual(choose('elements-play-button', 'three-directions'), { ok: true });
  assert.equal(choose('elements-play-button', 'work-out').ok, false);
  assert.deepEqual(choose('elements-watchlist-button', 'work-out'), { ok: true });

  assert.deepEqual(Object.keys(json('elements-play-button').variantInfo), ['a', 'b', 'c']);
  assert.match(entry('elements-play-button', 'c'), /selector: 'et-variant-tomflix-elements-play-button-c'/u);
  assert.ok(entry('elements-play-button', 'c').includes(parentStyles.trim().split('\n')[0]));
  assert.deepEqual(Object.keys(json('elements-watchlist-button').variantInfo), ['a']);
  assert.deepEqual(transformAngularFileSync(entry('elements-play-button', 'b'), DIRECTION_ENTRY).errors, []);

  const work = succeeds(project, 'open', '--product', product);
  assert.match(work, /tomflix\/elements-play-button mode three-directions: draw a, b, c/u);
  assert.match(work, /tomflix\/elements-watchlist-button mode work-out: work out direction a/u);
});

test('a parent is never offered a board: a board-only merged part becomes a sub-sketch that starts from it', (t) => {
  const { project, designRoot } = copyProject(t);
  const badgeDir = join(designRoot, product, 'components', 'rating-badge');
  const board =
    "@Component({ selector: 'et-variant-tomflix-components-rating-badge-a', template: `<span>Auf der Filmkarte</span>` })\n" +
    'export default class DirectionComponent {}\n';
  mkdirSync(badgeDir, { recursive: true });
  writeFileSync(join(badgeDir, DIRECTION_ENTRY), board);
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'components/rating-badge': {} }));
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'a', write }), { ok: true });

  const looked = succeeds(project, 'lookup', '--product', product, 'rating-badge');
  assert.match(looked, /rating-badge: merged components\/rating-badge as a board only, no piece to import/u);
  assert.doesNotMatch(looked, /@design\/components\/rating-badge/u);

  const parentFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  writeFileSync(parentFile, JSON.stringify({ ...readJson(parentFile), mode: 'work-out' }));
  const handout = succeeds(project, 'open', '--product', product);
  assert.doesNotMatch(handout, /import ComponentsRatingBadgePart/u);
  assert.match(handout, /run create --parent elements-kopfleiste --layer components --name rating-badge/u);

  const create = ['create', '--product', product, '--name', 'rating-badge', '--parent', sketch];
  assert.match(run(project, ...create, '--layer', 'elements').stderr, /is merged as components\/rating-badge/u);
  const created = succeeds(project, ...create, '--layer', 'components');
  const child = sketchDirOf(designRoot, product, 'components-rating-badge');
  assert.deepEqual(readJson(join(child, 'sketch.json')).parent, { sketch, direction: 'a' });
  assert.equal(readFileSync(join(child, 'a', DIRECTION_ENTRY), 'utf8'), board);
  assert.match(created, /direction a starts as the merged board of components\/rating-badge/u);

  const waiting = succeeds(project, 'open', '--product', product);
  assert.match(waiting, /elements-kopfleiste mode work-out waits for its open sub-sketches components\/rating-badge/u);
  assert.doesNotMatch(waiting, /every sub-sketch is merged/u);

  assert.deepEqual(
    chooseSubSketchMode({ designRoot, product, sketch: 'components-rating-badge', mode: 'work-out', write }),
    {
      ok: true,
    },
  );
  const childWork = succeeds(project, 'open', '--product', product);
  assert.match(
    childWork,
    /components-rating-badge mode work-out: .*starts as the merged board of components\/rating-badge/u,
  );
  assert.doesNotMatch(childWork, /a copy of the parent's pick/u);
});

test('a sub-sketch of a merged parent page starts from the merged page', (t) => {
  const { project, designRoot } = copyProject(t);
  const home = fileURLToPath(
    new URL('../server/__fixtures__/pages-home-merged/direction.component.ts.txt', import.meta.url),
  );
  const homeFile = join(designRoot, product, 'pages', 'home', DIRECTION_ENTRY);
  mkdirSync(dirname(homeFile), { recursive: true });
  cpSync(home, homeFile);
  rmSync(sketchDirOf(designRoot, product, sketch), { recursive: true });
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'pages/home': { hash: 'd49a772b5beabbcc', variant: 'l', decidedBy: 'user' } }),
  );

  const created = succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'header',
    '--parent',
    'pages-home',
  );
  assert.match(created, /direction a starts as a copy of the merged pages\/home \(direction l\)/u);
  const child = sketchDirOf(designRoot, product, 'elements-header');
  assert.deepEqual(readJson(join(child, 'sketch.json')).parent, { sketch: 'pages-home', direction: 'l' });
  assert.equal(
    readFileSync(join(child, 'a', DIRECTION_ENTRY), 'utf8'),
    readFileSync(home, 'utf8').replaceAll('et-variant-tomflix-pages-home-l', 'et-variant-tomflix-elements-header-a'),
  );
  const summary = readDesign(project).sketches.find(({ id }) => id === 'elements-header');
  assert.equal(summary?.parent?.target, 'pages/home');
});

test('a board-only merged part a piece can be taken from reaches a parent as its piece, never as a sub-sketch', (t) => {
  const { project, designRoot } = copyProject(t);
  const board = fileURLToPath(
    new URL('../server/__fixtures__/rating-badge-static/direction.component.ts', import.meta.url),
  );
  const badgeFile = join(designRoot, product, 'components', 'rating-badge', DIRECTION_ENTRY);
  mkdirSync(dirname(badgeFile), { recursive: true });
  cpSync(board, badgeFile);
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'components/rating-badge': {} }));
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'a', write }), { ok: true });
  const parentFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  writeFileSync(parentFile, JSON.stringify({ ...readJson(parentFile), mode: 'work-out' }));

  const handout = succeeds(project, 'open', '--product', product);
  assert.match(
    handout,
    /components\/rating-badge RatingBadge: import \{ RatingBadge \} from '@design\/components\/rating-badge'; .*<et-tomflix-rating-badge \/>/u,
  );
  assert.doesNotMatch(handout, /--name rating-badge/u);
  assert.doesNotMatch(handout, /declare `export const switches` over the part's real inputs/u);
  assert.match(handout, /a part with no state of its own declares no switches/u);

  rmSync(dirname(badgeFile), { recursive: true });
  writeFileSync(join(designRoot, product, 'merged.json'), '{}');
  succeeds(project, 'create', '--product', product, '--layer', 'components', '--name', 'rating-badge');
  const badgeSketch = { designRoot, product, sketch: 'components-rating-badge', write };
  cpSync(board, join(sketchDirOf(designRoot, product, badgeSketch.sketch), 'a', DIRECTION_ENTRY));
  assert.deepEqual(pickDirection({ ...badgeSketch, direction: 'a' }), { ok: true });
  assert.deepEqual(mergeSketch({ ...badgeSketch, isRed: () => false }), { ok: true });
  assert.match(readFileSync(badgeFile, 'utf8'), /export class RatingBadge \{/u);
});
