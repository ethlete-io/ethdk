import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  designRootOf,
  discardSketch,
  emptyDirectionSource,
  mergeSketch,
  notesDirOf,
  notesOf,
  pickDirection,
  readJson,
  type SketchJson,
  sketchDirOf,
  writeFileMaking,
  writeNote,
} from './sketch-actions.mts';
import { lookupLinesOf, lookupOutputOf, lookupPart } from '../agent/part-lookup.mjs';
import { markReady } from './sketch-ready.mts';
import { readDesign, sketchStore } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';
const parent = 'elements-kopfleiste';
const write = writeFileMaking;

const projectWithSubSketches = (context: TestContext, ...names: string[]) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-discard-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);

  assert.deepEqual(pickDirection({ designRoot, product, sketch: parent, direction: 'b', write }), { ok: true });

  for (const name of names) {
    const dir = sketchDirOf(designRoot, product, `elements-${name}`);
    const json: SketchJson = {
      target: `elements/${name}`,
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      parent: { sketch: parent, direction: 'b' },
    };

    write(join(dir, 'sketch.json'), JSON.stringify(json));
    write(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource(`et-variant-${name}-a`));
  }

  return { project, designRoot };
};

const parentJson = (designRoot: string) =>
  readJson<SketchJson>(join(sketchDirOf(designRoot, product, parent), 'sketch.json'));

test('discard removes the open sub-sketch and records its name and reason on the parent', (context) => {
  const { designRoot } = projectWithSubSketches(context, 'search-capsule', 'play-button');
  const sketch = 'elements-search-capsule';
  const parentFile = join(sketchDirOf(designRoot, product, parent), 'sketch.json');
  write(parentFile, JSON.stringify({ ...readJson<SketchJson>(parentFile), status: 'ready' }));
  const note = (text: string) => writeNote({ designRoot, product, sketch, on: { round: 'r1' }, text, write });

  assert.deepEqual(note('alle zu laut'), { ok: true });
  assert.deepEqual(note('doch keine Kapsel'), { ok: true });
  const [first, second] = notesOf(designRoot, product).filter(
    ({ note }) => note.sketch?.target === 'elements/search-capsule',
  );
  assert.ok(first && second);
  write(
    join(notesDirOf(designRoot, product), `${second.id}.json`),
    JSON.stringify({ ...second.note, addressed: { by: 'agent', reason: 'round', addressedAt: second.note.createdAt } }),
  );
  const newest = [first, second].sort((a, b) => a.note.createdAt.localeCompare(b.note.createdAt)).at(-1);
  assert.equal(
    readDesign(join(designRoot, '..', '..')).sketches.find(({ id }) => id === sketch)?.lastNote,
    newest?.note.text,
  );

  assert.deepEqual(discardSketch({ designRoot, product, sketch, reason: '  ', write }), {
    ok: false,
    reason: 'Der Grund fehlt.',
  });
  assert.equal(discardSketch({ designRoot, product, sketch: parent, reason: 'weg', write }).ok, false);

  assert.deepEqual(discardSketch({ designRoot, product, sketch, reason: ' Ich will gar keine Kapsel. ', write }), {
    ok: true,
  });

  assert.equal(existsSync(sketchDirOf(designRoot, product, sketch)), false);
  const json = parentJson(designRoot);
  assert.deepEqual(
    json.discarded?.map(({ name, reason }) => ({ name, reason })),
    [{ name: 'elements/search-capsule', reason: 'Ich will gar keine Kapsel.' }],
  );
  assert.equal(json.mode, undefined);
  assert.equal(json.status, 'in progress');
  assert.ok(
    notesOf(designRoot, product)
      .filter(({ note }) => note.sketch?.target === 'elements/search-capsule')
      .every(({ note }) => note.addressed),
  );
  assert.deepEqual(readDesign(join(designRoot, '..', '..')).sketches.find(({ id }) => id === parent)?.discarded, [
    { name: 'elements/search-capsule', reason: 'Ich will gar keine Kapsel.' },
  ]);
});

test('discarding the last open sub-sketch puts the parent into work-out, as a merge does', (context) => {
  const { designRoot } = projectWithSubSketches(context, 'search-capsule');

  assert.deepEqual(
    discardSketch({ designRoot, product, sketch: 'elements-search-capsule', reason: 'keine Kapsel', write }),
    { ok: true },
  );

  const json = parentJson(designRoot);
  assert.equal(json.mode, 'work-out');
  assert.equal(json.status, 'in progress');
  assert.equal(json.discarded?.length, 1);
});

test('POST /api/discard discards the sub-sketch it names', async (context) => {
  const { project, designRoot } = projectWithSubSketches(context, 'search-capsule');

  const server = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(project)],
  });
  context.after(() => server.close());

  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  context.after(() => http.close());
  const { port } = http.address() as AddressInfo;

  const refused = await fetch(`http://127.0.0.1:${port}/api/discard`, {
    method: 'POST',
    body: JSON.stringify({ product, sketch: 'elements-search-capsule', reason: 5 }),
  });
  assert.equal(refused.status, 409, await refused.text());

  const response = await fetch(`http://127.0.0.1:${port}/api/discard`, {
    method: 'POST',
    body: JSON.stringify({ product, sketch: 'elements-search-capsule', reason: 'keine Kapsel' }),
  });

  assert.equal(response.status, 200, await response.text());
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'elements-search-capsule')), false);
  assert.equal(parentJson(designRoot).discarded?.[0]?.reason, 'keine Kapsel');
});

test('a ready that runs while the user discards keeps the discard and is not ready', (context) => {
  const { designRoot } = projectWithSubSketches(context, 'search-capsule');
  const dir = sketchDirOf(designRoot, product, parent);
  write(join(dir, 'sketch.json'), JSON.stringify({ target: 'elements/header', status: 'in progress' }));
  for (const key of ['a', 'b', 'c']) rmSync(join(dir, key), { recursive: true, force: true });
  write(join(dir, 'a', 'direction.component.ts'), '@Component({ styles: `.icon { fill: var(--x, #fff); }` })');

  const result = markReady({
    designRoot,
    product,
    sketch: parent,
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => {
      discardSketch({ designRoot, product, sketch: 'elements-search-capsule', reason: 'keine Kapsel', write });
      return new Map<string, string>();
    },
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: { defined: new Set<string>(), channels: new Set<string>() },
    write,
  });

  assert.equal(result.ok, false);
  assert.equal(parentJson(designRoot).status, 'in progress');
  assert.equal(parentJson(designRoot).discarded?.[0]?.reason, 'keine Kapsel');
});

test('after a discard lookup offers no sub-sketch, and the merge keeps the reason on the part', (context) => {
  const { project, designRoot } = projectWithSubSketches(context, 'search-capsule');
  discardSketch({ designRoot, product, sketch: 'elements-search-capsule', reason: 'keine Kapsel', write });

  const [line] = lookupOutputOf([['search-capsule', lookupPart(designRoot, product, 'search-capsule')]], new Map());
  assert.match(line ?? '', /^search-capsule: discarded elements\/search-capsule in elements\/header: "keine Kapsel"/u);
  assert.doesNotMatch(
    lookupOutputOf([['search-capsule', lookupPart(designRoot, product, 'search-capsule')]], new Map()).join('\n'),
    /create --parent/u,
  );

  const parentFile = join(sketchDirOf(designRoot, product, parent), 'sketch.json');
  write(parentFile, JSON.stringify({ ...readJson<SketchJson>(parentFile), status: 'ready' }));
  assert.deepEqual(mergeSketch({ designRoot, product, sketch: parent, isRed: () => false, write }), { ok: true });

  const part = readDesign(project).parts.find((entry) => entry.part === 'elements/header');
  assert.deepEqual(part?.discarded, [{ name: 'elements/search-capsule', reason: 'keine Kapsel' }]);
  assert.match(
    lookupLinesOf(lookupPart(designRoot, product, 'search-capsule'), 'search-capsule')[0] ?? '',
    /in elements\/header: "keine Kapsel"/u,
  );
});

const readyLastChild = (designRoot: string, importsChild: boolean) => {
  const parentFile = join(sketchDirOf(designRoot, product, parent), 'sketch.json');
  write(parentFile, JSON.stringify({ ...readJson<SketchJson>(parentFile), status: 'ready' }));
  write(
    join(sketchDirOf(designRoot, product, parent), 'b', 'direction.component.ts'),
    importsChild
      ? "import { SearchCapsule } from '@design/elements/search-capsule';\n@Component({ selector: 'et-variant-b', template: '' }) export default class {}"
      : "@Component({ selector: 'et-variant-b', template: '' }) export default class {}",
  );
  const child = 'elements-search-capsule';
  write(
    join(sketchDirOf(designRoot, product, child), 'sketch.json'),
    JSON.stringify({
      ...readJson<SketchJson>(join(sketchDirOf(designRoot, product, child), 'sketch.json')),
      status: 'ready',
      direction: { variant: 'a' },
    }),
  );

  return child;
};

const mergeLastChild = (designRoot: string, importsChild: boolean) => {
  const child = readyLastChild(designRoot, importsChild);

  assert.deepEqual(mergeSketch({ designRoot, product, sketch: child, isRed: () => false, write }), { ok: true });

  return parentJson(designRoot);
};

test('merging the last sub-sketch keeps a ready page ready when its picked direction imports the part', (context) => {
  const { designRoot } = projectWithSubSketches(context, 'search-capsule');
  const json = mergeLastChild(designRoot, true);

  assert.equal(json.status, 'ready');
  assert.equal(json.mode, 'work-out');
});

test('merging the last sub-sketch works the page out when its picked direction does not import the part', (context) => {
  const { designRoot } = projectWithSubSketches(context, 'search-capsule');

  assert.equal(mergeLastChild(designRoot, false).status, 'in progress');
});

test('POST /api/merge of the last sub-sketch keeps a ready page ready that imports the part', async (context) => {
  const { project, designRoot } = projectWithSubSketches(context, 'search-capsule');
  const child = readyLastChild(designRoot, true);

  const server = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(project)],
  });
  context.after(() => server.close());

  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  context.after(() => http.close());
  const { port } = http.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/api/merge`, {
    method: 'POST',
    body: JSON.stringify({ product, sketch: child }),
  });

  assert.equal(response.status, 200, await response.text());
  const json = parentJson(designRoot);
  assert.equal(json.status, 'ready');
  assert.equal(json.checkingFor, undefined);
});
