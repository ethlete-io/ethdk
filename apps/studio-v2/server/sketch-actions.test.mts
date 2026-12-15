import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test, type TestContext } from 'node:test';
import {
  awaitedBlocksOf,
  chooseSubSketchMode,
  designRootOf,
  discardSketch,
  emptyDirectionSource,
  mergedDirectionOf,
  mergeSketch,
  notesDirOf,
  notesOf,
  parentLookOf,
  pickAxes,
  pickDirection,
  readJson,
  roundPicksOf,
  sketchDirOf,
  type SketchJson,
  startRound,
  writeFileMaking,
  writeNote,
} from './sketch-actions.mts';
import { fileURLToPath } from 'node:url';
import { readDesign, sketchStore } from './sketch-store.mts';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'vite';
import { lookupLinesOf, lookupOutputOf, lookupPart } from '../agent/part-lookup.mjs';
import { markReady } from './sketch-ready.mts';
import { mergedSdkFileOf } from './merged-parts.mts';
import { addressedNoteLabel } from '../src/app/notes/addressed-note-label.mts';
import { Worker } from 'node:worker_threads';

describe('merge waits on awaited sub-sketches', () => {
  const product = 'blog';

  const designWith = (context: { after: (fn: () => void) => void }, sketches: Record<string, SketchJson>) => {
    const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-awaited-blocks-')));
    context.after(() => rmSync(designRoot, { recursive: true, force: true }));
    for (const [sketch, json] of Object.entries(sketches)) {
      const dir = sketchDirOf(designRoot, product, sketch);
      writeFileMaking(join(dir, 'sketch.json'), `${JSON.stringify(json, null, 2)}\n`);
      writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource(`et-${sketch}-a`));
    }

    return designRoot;
  };

  const pickedPage = (blocks?: string[]): SketchJson => ({
    target: 'pages/article',
    createdAt: '2026-12-09T10:00:00.000Z',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
    direction: { variant: 'a', decidedAt: '2026-12-09T11:00:00.000Z' },
    ...(blocks ? { blocks } : {}),
  });

  const merge = (designRoot: string, sketch: string) =>
    mergeSketch({ designRoot, product, sketch, isRed: () => false, write: writeFileMaking });

  // Tom 09.12.: right after the pick of a page, Mergen stays closed until the agent has made its sub-sketches.
  test('a picked page does not merge before the agent made the sub-sketches of its blocks', (t) => {
    const designRoot = designWith(t, { 'pages-article': pickedPage(['components/article-hero']) });

    assert.deepEqual(awaitedBlocksOf(designRoot, product, 'pages-article', pickedPage(['components/article-hero'])), {
      blocks: ['components/article-hero'],
    });
    assert.deepEqual(merge(designRoot, 'pages-article'), {
      ok: false,
      reason: 'Wartet auf Unterskizzen: components/article-hero.',
    });
  });

  test('a picked page without named blocks waits until it has a sub-sketch', (t) => {
    const designRoot = designWith(t, { 'pages-article': pickedPage() });

    assert.deepEqual(merge(designRoot, 'pages-article'), {
      ok: false,
      reason: 'Wartet auf Unterskizzen: der Agent benennt die Blöcke der Seite.',
    });
  });

  test('once the sub-sketch exists the page waits for its merge, not for the agent', (t) => {
    const designRoot = designWith(t, {
      'pages-article': pickedPage(['components/article-hero']),
      'components-article-hero': {
        target: 'components/article-hero',
        createdAt: '2026-12-09T11:01:00.000Z',
        parent: { sketch: 'pages-article', direction: 'a' },
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' } },
      },
    });
    const page = readJson<SketchJson>(join(sketchDirOf(designRoot, product, 'pages-article'), 'sketch.json'));

    assert.equal(awaitedBlocksOf(designRoot, product, 'pages-article', page), null);
    assert.deepEqual(merge(designRoot, 'pages-article'), {
      ok: false,
      reason: 'Erst die Teile mergen: components/article-hero.',
    });
  });

  const TOMFLIX_HEADER = `import { Component, input } from '@angular/core';

@Component({
  selector: 'et-tomflix-header',
  template: \`
    <header class="top">
      <et-logo-mark />
      <nav aria-label="Hauptnavigation">
        <a href="#" [attr.aria-current]="aktiv() === 'home' ? 'page' : null">Home</a>
        <a href="#" [attr.aria-current]="aktiv() === 'bibliothek' ? 'page' : null">Bibliothek</a>
      </nav>
    </header>
  \`,
})
export class Header {
  aktiv = input<'home' | 'bibliothek'>('home');
}

@Component({ selector: 'et-variant-tomflix-pages-header-a', template: \`<et-tomflix-header />\`, imports: [Header] })
export default class DirectionComponent {}
`;

  const headerBlock = (target: string): SketchJson => ({
    target,
    status: 'ready',
    createdAt: '2026-12-12T01:06:43.953Z',
    parent: { sketch: 'pages-home', direction: 'a' },
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  });

  const designWithHeader = (context: { after: (fn: () => void) => void }, sketches: Record<string, SketchJson>) => {
    const designRoot = designWith(context, sketches);
    writeFileMaking(
      join(sketchDirOf(designRoot, product, 'pages-header'), 'a', 'direction.component.ts'),
      TOMFLIX_HEADER,
    );

    return designRoot;
  };

  // B1607: tomflix-b1283b drew Home and Bibliothek as two hand links in the header block; nothing asked for a nav-item.
  test('a ready header block with two hand links waits for a nav-item sub-sketch before it merges', (t) => {
    const designRoot = designWithHeader(t, {
      'pages-home': pickedPage(['pages/header']),
      'pages-header': headerBlock('pages/header'),
    });
    const header = readJson<SketchJson>(join(sketchDirOf(designRoot, product, 'pages-header'), 'sketch.json'));

    assert.deepEqual(awaitedBlocksOf(designRoot, product, 'pages-header', header), {
      blocks: ['components/nav-item'],
      repeats: { 'components/nav-item': 'a ×2 "Home", "Bibliothek"' },
    });
    assert.deepEqual(merge(designRoot, 'pages-header'), {
      ok: false,
      reason: 'Wartet auf Unterskizzen: components/nav-item.',
    });
  });

  test('a picked component with two hand links waits for its nav-item, then for its merge', (t) => {
    const component: SketchJson = {
      target: 'components/header',
      status: 'ready',
      createdAt: '2026-12-12T01:06:43.953Z',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      direction: { variant: 'a', decidedAt: '2026-12-12T02:00:00.000Z' },
    };
    const designRoot = designWith(t, { 'components-header': component });
    writeFileMaking(
      join(sketchDirOf(designRoot, product, 'components-header'), 'a', 'direction.component.ts'),
      TOMFLIX_HEADER,
    );

    assert.deepEqual(merge(designRoot, 'components-header'), {
      ok: false,
      reason: 'Wartet auf Unterskizzen: components/nav-item.',
    });

    writeFileMaking(
      join(sketchDirOf(designRoot, product, 'components-nav-item'), 'sketch.json'),
      `${JSON.stringify({ ...headerBlock('components/nav-item'), status: 'in progress', parent: { sketch: 'components-header', direction: 'a' } }, null, 2)}\n`,
    );

    assert.equal(awaitedBlocksOf(designRoot, product, 'components-header', component), null);
    assert.deepEqual(merge(designRoot, 'components-header'), {
      ok: false,
      reason: 'Erst die Teile mergen: components/nav-item.',
    });
  });

  test('a header block still in progress, or one without repeated links, awaits nothing', (t) => {
    const designRoot = designWithHeader(t, {
      'pages-home': pickedPage(['pages/header']),
      'pages-header': { ...headerBlock('pages/header'), status: 'in progress' },
      'components-footer': headerBlock('components/footer'),
    });

    assert.equal(
      awaitedBlocksOf(designRoot, product, 'pages-header', { ...headerBlock('pages/header'), status: 'in progress' }),
      null,
    );
    assert.equal(awaitedBlocksOf(designRoot, product, 'components-footer', headerBlock('components/footer')), null);
  });
});

describe('axes', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'tomflix';
  const sketch = 'components-film-card';
  const write = writeFileMaking;

  const scopedRound = (context: { after: (fn: () => void) => void }, extra: Partial<SketchJson> = {}) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-axes-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const theme = { surface: null, color: null };
    const json: SketchJson = {
      target: 'components/film-card',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
      mode: 'three-directions',
      change: { part: 'components/film-card', notes: ['N1'] },
      scope: {
        note: 'N1',
        caseId: 'tonal-focus',
        theme,
        forms: [
          { inputs: { variant: 'tonal' }, caseId: 'tonal-focus', theme },
          { inputs: { variant: 'filled' }, caseId: 'filled', theme },
        ],
        touches: ['interaction:focus-visible'],
      },
      ...extra,
    };

    write(join(dir, 'sketch.json'), JSON.stringify(json));
    for (const key of ['a', 'b', 'c'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-axes-${key}`));

    return { project, designRoot, file: join(dir, 'sketch.json') };
  };

  test('a pick in a scoped rebuild round starts the work-out of that direction', (context) => {
    const { designRoot, file } = scopedRound(context);

    assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
    const json = readJson<SketchJson>(file);
    assert.equal(json.mode, 'work-out');
    assert.equal(json.direction?.variant, 'b');
  });

  test('the axes Tom picks for a scoped work-out are stored on the sketch and reach its summary', (context) => {
    const { project, designRoot, file } = scopedRound(context, {
      mode: 'work-out',
      direction: { variant: 'b', decidedAt: '2026-12-09T00:00:00.000Z' },
    });
    const axes = { rows: '@theme', columns: 'variant' };

    assert.deepEqual(pickAxes({ designRoot, product, sketch, ...axes, write }), { ok: true });
    assert.deepEqual(readJson<SketchJson>(file).axes, axes);
    const summary = readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);
    assert.deepEqual(summary?.axes, axes);
  });

  test('axes are refused before the work-out and for the same axis twice', (context) => {
    const { designRoot, file } = scopedRound(context);

    assert.equal(pickAxes({ designRoot, product, sketch, rows: 'variant', columns: '@theme', write }).ok, false);
    write(file, JSON.stringify({ ...readJson<SketchJson>(file), mode: 'work-out' }));
    assert.equal(pickAxes({ designRoot, product, sketch, rows: 'variant', columns: 'variant', write }).ok, false);
    assert.equal(readJson<SketchJson>(file).axes, undefined);
  });

  test('a page change in work-out accepts one axis', (context) => {
    const { designRoot, file } = scopedRound(context, {
      target: 'pages/home',
      change: { part: 'pages/home', notes: ['N1'] },
      scope: undefined,
      mode: 'work-out',
      direction: { variant: 'a', decidedAt: '2026-12-09T00:00:00.000Z' },
    });

    assert.deepEqual(pickAxes({ designRoot, product, sketch, rows: '@width', columns: '', write }), { ok: true });
    assert.deepEqual(readJson<SketchJson>(file).axes, { rows: '@width' });
    assert.equal(pickAxes({ designRoot, product, sketch, rows: '', columns: '', write }).ok, false);
  });
});

describe('discard', () => {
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
      JSON.stringify({
        ...second.note,
        addressed: { by: 'agent', reason: 'round', addressedAt: second.note.createdAt },
      }),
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

  test('discard removes a top-level open sketch, merged parts stay, open sub-sketches block it', (context) => {
    const { designRoot } = projectWithSubSketches(context, 'search-capsule');
    const mergedBefore = existsSync(join(designRoot, product, 'elements'));

    assert.equal(discardSketch({ designRoot, product, sketch: parent, reason: 'weg', write }).ok, false);
    assert.ok(existsSync(sketchDirOf(designRoot, product, parent)));

    discardSketch({ designRoot, product, sketch: 'elements-search-capsule', reason: 'keine Kapsel', write });

    assert.deepEqual(discardSketch({ designRoot, product, sketch: parent, reason: '  ', write }), {
      ok: false,
      reason: 'Der Grund fehlt.',
    });
    assert.deepEqual(discardSketch({ designRoot, product, sketch: parent, reason: 'Streuner', write }), { ok: true });
    assert.equal(existsSync(sketchDirOf(designRoot, product, parent)), false);
    assert.equal(existsSync(join(designRoot, product, 'elements')), mergedBefore);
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
    assert.match(
      line ?? '',
      /^search-capsule: discarded elements\/search-capsule in elements\/header: "keine Kapsel"/u,
    );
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

  const readyLastChild = (designRoot: string, importsChild: boolean, parentStatus: 'ready' | 'checking' = 'ready') => {
    const parentFile = join(sketchDirOf(designRoot, product, parent), 'sketch.json');
    write(parentFile, JSON.stringify({ ...readJson<SketchJson>(parentFile), status: parentStatus }));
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

  const mergeLastChild = (designRoot: string, importsChild: boolean, parentStatus: 'ready' | 'checking' = 'ready') => {
    const child = readyLastChild(designRoot, importsChild, parentStatus);

    assert.deepEqual(mergeSketch({ designRoot, product, sketch: child, isRed: () => false, write }), { ok: true });

    return parentJson(designRoot);
  };

  test('merging the last sub-sketch keeps a ready page ready when its picked direction imports the part', (context) => {
    const { designRoot } = projectWithSubSketches(context, 'search-capsule');
    const json = mergeLastChild(designRoot, true);

    assert.equal(json.status, 'ready');
    assert.equal(json.mode, 'work-out');
  });

  test('merging the last sub-sketch keeps a checking page checking when its picked direction imports the part', (context) => {
    const { designRoot } = projectWithSubSketches(context, 'search-capsule');
    const json = mergeLastChild(designRoot, true, 'checking');

    assert.equal(json.status, 'checking');
    assert.equal(json.mode, 'work-out');
  });

  test('merging the last sub-sketch works a checking page out when its picked direction does not import the part', (context) => {
    const { designRoot } = projectWithSubSketches(context, 'search-capsule');

    assert.equal(mergeLastChild(designRoot, false, 'checking').status, 'in progress');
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
});

describe('merged direction', () => {
  const drawnSource = (key: string) =>
    emptyDirectionSource(`et-variant-merge-${key}`).replace('template: ``', `template: \`<p>${key}</p>\``);

  const sketchWith = (
    context: { after: (fn: () => void) => void },
    json: SketchJson,
    directions: Record<string, 'drawn' | 'empty'>,
  ) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merged-direction-')));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const [key, state] of Object.entries(directions))
      writeFileMaking(
        join(dir, key, 'direction.component.ts'),
        state === 'drawn' ? drawnSource(key) : emptyDirectionSource(`et-variant-merge-${key}`),
      );

    return dir;
  };

  const workOutChange = (variantInfo: SketchJson['variantInfo'], rounds = [{ key: 'r1' }]): SketchJson => ({
    target: 'elements/button',
    mode: 'work-out',
    change: { part: 'elements/button', notes: [] },
    rounds,
    variantInfo,
  });

  test('a work-out round with three drawn directions and no pick merges nothing', (t) => {
    const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r2' }, c: { round: 'r2' }, d: { round: 'r2' } }, [
      { key: 'r1' },
      { key: 'r2' },
    ]);
    const dir = sketchWith(t, json, { a: 'drawn', b: 'drawn', c: 'drawn', d: 'drawn' });

    assert.equal(mergedDirectionOf(dir, json), undefined);
  });

  test('a work-out round merges its one drawn direction, also when it is not the first key', (t) => {
    const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
    const dir = sketchWith(t, json, { a: 'empty', b: 'drawn', c: 'empty' });

    assert.equal(mergedDirectionOf(dir, json), 'b');
  });

  test('a work-out round with no drawn direction merges nothing', (t) => {
    const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
    const dir = sketchWith(t, json, { a: 'empty', b: 'empty', c: 'empty' });

    assert.equal(mergedDirectionOf(dir, json), undefined);
  });

  test("a worked-out sub-sketch's first round merges a, never the folded b and c", (t) => {
    const json: SketchJson = {
      target: 'elements/play-button',
      mode: 'work-out',
      parent: { sketch: 'components-filmdetail-kopf', direction: 'a' },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
    };
    const dir = sketchWith(t, json, { a: 'drawn', b: 'drawn', c: 'drawn' });

    assert.equal(mergedDirectionOf(dir, json), 'a');
  });

  test('a sub-sketch with no mode yet merges its one drawn direction a', (t) => {
    const json: SketchJson = {
      target: 'components/contact-channels',
      parent: { sketch: 'pages-kontakt', direction: 'c' },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    };
    const dir = sketchWith(t, json, { a: 'drawn' });

    assert.equal(mergedDirectionOf(dir, json), 'a');
  });

  test('a change with no mode yet merges its one drawn direction a', (t) => {
    const json: SketchJson = {
      target: 'foundations/icons',
      change: { part: 'foundations/icons', notes: [] },
      status: 'ready',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    };
    const dir = sketchWith(t, json, { a: 'drawn' });

    assert.equal(mergedDirectionOf(dir, json), 'a');
  });

  test('a worked-out change round with several new directions goes back to a pick and merges nothing before it', (t) => {
    const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merged-round-')));
    t.after(() => rmSync(designRoot, { recursive: true, force: true }));
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-button');
    writeFileMaking(
      join(sketchDir, 'sketch.json'),
      JSON.stringify(workOutChange({ a: { round: 'r1' } }, [{ key: 'r1' }])),
    );
    writeFileMaking(join(sketchDir, 'a', 'direction.component.ts'), drawnSource('a'));

    const round = startRound({
      designRoot,
      product: 'tomflix',
      sketch: 'elements-button',
      note: 'runder',
      write: writeFileMaking,
    });
    assert.deepEqual(round, { ok: true });
    const bFile = join(sketchDir, 'b', 'direction.component.ts');
    writeFileSync(bFile, readFileSync(bFile, 'utf8').replace('<p>a</p>', '<p>b worked out</p>'));
    const json = readJson<SketchJson>(join(sketchDir, 'sketch.json'));

    assert.deepEqual(
      Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2'),
      ['b', 'c', 'd'],
    );
    // Tom 09.12.: a round that brings several directions on a worked-out change lets the user pick again.
    assert.equal(json.mode, 'three-directions');
    assert.equal(mergedDirectionOf(sketchDir, json), undefined);
  });

  test("a work-out round judges a direction by its board's template, in any literal form", (t) => {
    const json = workOutChange({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } });
    const dir = sketchWith(t, json, { a: 'empty', b: 'drawn', c: 'empty' });
    const piece = "@Component({ selector: 'et-merge-piece', template: `` })\nexport class MergePiece {}\n\n";
    writeFileMaking(join(dir, 'b', 'direction.component.ts'), piece + drawnSource('b'));
    writeFileMaking(
      join(dir, 'c', 'direction.component.ts'),
      emptyDirectionSource('et-variant-merge-c').replace('template: ``', "template: ''"),
    );

    assert.equal(mergedDirectionOf(dir, json), 'b');
  });

  test('a scoped SDK merge keeps the board tag, so board and package users stay byte for byte', (t) => {
    const root = mkdtempSync(join(tmpdir(), 'studio-v2-scoped-merge-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(join(root, 'sdk'));
    const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
    const consumerRoot = designRootOf(consumer.project);
    const part = 'components/button';
    const sketch = 'components-button';
    const note = 'focus-note';
    const sketchDir = sketchDirOf(designRoot, 'sdk', sketch);
    const rebuilt = join(designRoot, 'sdk', 'rebuilds', note);
    const matrix = join(designRoot, 'sdk', part);
    const mergedDir = join(designRoot, 'sdk', 'merged-v2');
    const sdkImport = '@design-sdk/components/button';
    const hostDir = join(consumerRoot, 'tomflix', 'components', 'movie');
    const host = join(hostDir, 'direction.component.ts');
    const secondHost = join(consumerRoot, 'tomflix', 'components', 'poster');
    const packageHost = join(consumerRoot, 'tomflix', 'components', 'package-user', 'direction.component.ts');
    const unrelated = join(consumerRoot, 'tomflix', 'components', 'other', 'direction.component.ts');
    const hostSource = `import Button from '${sdkImport}';
@Component({ selector: 'et-movie', imports: [Button], template: '<article><et-button variant="tonal" /></article>' })
export default class Movie {}`;

    writeFileMaking(
      join(designRoot, 'sdk', 'merged.json'),
      JSON.stringify({ [part]: 'legacy', 'components/card': {} }),
    );
    writeFileMaking(join(matrix, 'button.ts'), 'export const grid = {};');
    writeFileMaking(join(matrix, 'button.css'), '.legacy {}');
    writeFileMaking(join(rebuilt, 'revisions', '1', 'after', 'direction.component.ts'), drawnSource('rebuild'));
    writeFileMaking(join(designRoot, 'sdk', 'rebuilds', 'other-note', 'inventory.json'), '[]');
    writeFileMaking(
      join(mergedDir, part, 'direction.component.ts'),
      drawnSource('previous').replace('et-variant-merge-previous', 'et-button'),
    );
    writeFileMaking(join(mergedDir, part, 'cases.json'), '[{"id":"tonal-focus-visible"}]');
    writeFileMaking(
      join(consumerRoot, 'tomflix', 'merged.json'),
      '{"components/movie":{},"components/poster":{},"components/package-user":{},"components/other":{}}',
    );
    writeFileMaking(host, hostSource);
    writeFileMaking(
      packageHost,
      hostSource.replace(
        `import Button from '${sdkImport}';`,
        "import { ButtonComponent as Button } from '@ethlete/components';",
      ),
    );
    const packageSource = readFileSync(packageHost);
    const secondTemplate = '<section><et-button variant="filled"></et-button></section>';
    writeFileMaking(join(secondHost, 'poster.html'), secondTemplate);
    writeFileMaking(
      join(secondHost, 'direction.component.ts'),
      `import { default as Button } from '${sdkImport}';
@Component({ selector: 'et-poster', imports: [Button], templateUrl: './poster.html' })
export default class Poster {}`,
    );
    const unrelatedSource = hostSource.replace('import Button from', 'import type Button from');
    writeFileMaking(unrelated, unrelatedSource);
    writeFileMaking(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({
        ...workOutChange({ b: { round: 'r1' } }),
        target: part,
        change: { part, notes: [note] },
        status: 'ready',
        direction: { variant: 'b', decidedAt: '2026-12-09' },
        sdkFor: { ...consumer, part },
        scope: {
          note,
          caseId: 'tonal-focus-visible',
          consumer,
          forms: [],
          touches: [],
          theme: { surface: null, color: null },
        },
      } satisfies SketchJson),
    );
    const workedOut = `import { Component, input } from '@angular/core';
export const switches = { variant: ['filled', 'tonal'] } as const;
@Component({ selector: 'et-variant-merge-b', template: '<button [attr.data-variant]="variant()">Play</button>' })
export default class PlayButton { readonly variant = input('filled'); }
`;
    writeFileMaking(join(sketchDir, 'b', 'direction.component.ts'), workedOut);
    writeFileMaking(join(sketchDir, 'b', 'cases.json'), '[{"id":"tonal-focus-visible"}]');
    writeFileMaking(join(sketchDir, 'drawings.json'), '[]');

    assert.deepEqual(mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking }), {
      ok: true,
    });

    assert.deepEqual(readdirSync(join(mergedDir, part)), ['direction.component.ts']);
    assert.equal(existsSync(matrix), false);
    assert.equal(existsSync(rebuilt), false);
    assert.equal(existsSync(sketchDir), false);
    assert.equal(existsSync(join(designRoot, 'sdk', 'rebuilds', 'other-note', 'inventory.json')), true);
    assert.deepEqual(readJson(join(designRoot, 'sdk', 'merged.json')), { 'components/card': {} });
    const entry = mergedSdkFileOf(mergedDir, sdkImport);
    assert.ok(entry);
    assert.equal(readFileSync(entry, 'utf8'), workedOut.replace('et-variant-merge-b', 'et-button'));
    assert.deepEqual(readFileSync(packageHost), packageSource);
    assert.equal(readFileSync(host, 'utf8'), hostSource);
    assert.equal(readFileSync(join(secondHost, 'poster.html'), 'utf8'), secondTemplate);
    assert.equal(readFileSync(unrelated, 'utf8'), unrelatedSource);
  });

  test("a merged part's board gets the fixed part tag, and the open parent and merged users name it", (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-part-tag-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(root);
    const parentDir = sketchDirOf(designRoot, 'tomflix', 'components-catalog-bar');
    const childDir = sketchDirOf(designRoot, 'tomflix', 'elements-search-capsule');
    const user = join(designRoot, 'tomflix', 'pages', 'home', 'direction.component.ts');
    const hostOf = (tag: string) => `import { Component } from '@angular/core';
import SearchCapsule from '@design/elements/search-capsule';
@Component({ selector: 'et-host', imports: [SearchCapsule], template: '<header><${tag}></${tag}></header>' })
export default class Host {}
`;
    const childTag = 'et-variant-tomflix-elements-search-capsule-a';

    writeFileMaking(
      join(parentDir, 'sketch.json'),
      JSON.stringify({ target: 'components/catalog-bar', createdAt: '1' }),
    );
    writeFileMaking(join(parentDir, 'a', 'direction.component.ts'), hostOf(childTag));
    writeFileMaking(join(designRoot, 'tomflix', 'merged.json'), '{"pages/home":{}}');
    writeFileMaking(user, hostOf('et-variant-tomflix-elements-search-capsule-b'));
    writeFileMaking(
      join(childDir, 'sketch.json'),
      JSON.stringify({
        target: 'elements/search-capsule',
        createdAt: '2',
        parent: { sketch: 'components-catalog-bar', direction: 'a' },
        mode: 'work-out',
        status: 'ready',
        rounds: [{ key: 'r1' }],
        direction: { variant: 'a', decidedAt: '2026-12-09' },
      } satisfies SketchJson),
    );
    for (const key of ['a', 'b'])
      writeFileMaking(
        join(childDir, key, 'direction.component.ts'),
        emptyDirectionSource(`et-variant-tomflix-elements-search-capsule-${key}`).replace(
          'template: ``',
          'template: `<span>Suche</span>`',
        ),
      );

    assert.deepEqual(
      mergeSketch({
        designRoot,
        product: 'tomflix',
        sketch: 'elements-search-capsule',
        isRed: () => false,
        write: writeFileMaking,
      }),
      { ok: true },
    );

    const fixed = 'et-tomflix-search-capsule-board';
    const merged = readFileSync(
      join(designRoot, 'tomflix', 'elements', 'search-capsule', 'direction.component.ts'),
      'utf8',
    );
    assert.match(merged, new RegExp(`selector: '${fixed}'`, 'u'));
    assert.doesNotMatch(merged, /et-variant-/u);
    assert.equal(readFileSync(join(parentDir, 'a', 'direction.component.ts'), 'utf8'), hostOf(fixed));
    assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
  });

  test('an SDK part keeps one fixed board tag across merges, and the SDK users name it', (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sdk-part-tag-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(join(root, 'sdk'));
    const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
    const part = 'components/button';
    const sketch = 'components-button';
    const sdkImport = '@design-sdk/components/button';
    const fixed = 'et-sdk-button-board';
    const mergedEntry = join(designRoot, 'sdk', 'merged-v2', part, 'direction.component.ts');
    const user = join(designRoot, 'sdk', 'components', 'toolbar', 'direction.component.ts');
    const otherDir = sketchDirOf(designRoot, 'sdk', 'components-card');
    const otherDirection = join(otherDir, 'a', 'direction.component.ts');
    const hostOf = (tag: string) => `import Button from '${sdkImport}';
@Component({ selector: 'et-toolbar', imports: [Button], template: '<nav><${tag}></${tag}></nav>' })
export default class Toolbar {}
`;
    const merge = (key: string) => {
      writeFileMaking(
        join(sketchDirOf(designRoot, 'sdk', sketch), 'sketch.json'),
        JSON.stringify({
          ...workOutChange({ [key]: { round: 'r1' } }),
          target: part,
          change: { part, notes: [] },
          status: 'ready',
          direction: { variant: key, decidedAt: '2026-12-09' },
          sdkFor: { ...consumer, part },
        } satisfies SketchJson),
      );
      writeFileMaking(
        join(sketchDirOf(designRoot, 'sdk', sketch), key, 'direction.component.ts'),
        emptyDirectionSource(`et-variant-sdk-components-button-${key}`).replace('template: ``', '[x]'),
      );

      return mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking });
    };

    writeFileMaking(join(designRoot, 'sdk', 'merged.json'), '{"components/toolbar":{}}');
    writeFileMaking(user, hostOf('et-variant-sdk-components-button-b'));
    writeFileMaking(
      join(otherDir, 'sketch.json'),
      JSON.stringify({ target: 'components/card', createdAt: '1' } satisfies SketchJson),
    );
    writeFileMaking(otherDirection, hostOf('et-variant-sdk-components-button-b'));

    assert.deepEqual(merge('b'), { ok: true });
    assert.match(readFileSync(mergedEntry, 'utf8'), new RegExp(`selector: '${fixed}'`, 'u'));
    assert.doesNotMatch(readFileSync(mergedEntry, 'utf8'), /et-variant-/u);
    assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
    assert.equal(readFileSync(otherDirection, 'utf8'), hostOf(fixed));

    writeFileMaking(user, hostOf('et-variant-sdk-components-button-c'));

    assert.deepEqual(merge('c'), { ok: true });
    assert.match(readFileSync(mergedEntry, 'utf8'), new RegExp(`selector: '${fixed}'`, 'u'));
    assert.equal(readFileSync(user, 'utf8'), hostOf(fixed));
  });

  test('a new part still in progress refuses the merge though a direction is picked', (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merge-not-ready-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(root);
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-play-button');
    writeFileMaking(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({
        target: 'elements/play-button',
        createdAt: '1',
        status: 'in progress',
        rounds: [{ key: 'r1' }],
        variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
        direction: { variant: 'b', decidedAt: '2026-12-09' },
      } satisfies SketchJson),
    );
    for (const key of ['a', 'b', 'c'])
      writeFileMaking(join(sketchDir, key, 'direction.component.ts'), drawnSource(key));

    // Tom 09.12.: every part merges only once it is ready; picking stays allowed before.
    assert.deepEqual(
      mergeSketch({
        designRoot,
        product: 'tomflix',
        sketch: 'elements-play-button',
        isRed: () => false,
        write: writeFileMaking,
      }),
      { ok: false, reason: 'Erst mergen, wenn der Sketch ready ist.' },
    );
    assert.equal(existsSync(join(designRoot, 'tomflix', 'elements', 'play-button')), false);
  });

  test('a checking sketch refuses the merge naming what is still open: the adaptation, then Gesehen', (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merge-checking-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(root);
    const sketchDir = sketchDirOf(designRoot, 'tomflix', 'elements-play-button');
    const writeSketch = (recheck: SketchJson['recheck']) =>
      writeFileMaking(
        join(sketchDir, 'sketch.json'),
        JSON.stringify({
          target: 'elements/play-button',
          createdAt: '1',
          status: 'checking',
          checkingFor: { part: 'components/serien-karte', at: '2026-12-14' },
          recheck,
          rounds: [{ key: 'r1' }],
          variantInfo: { a: { round: 'r1' }, b: { round: 'r1' } },
          direction: { variant: 'b', decidedAt: '2026-12-14' },
        } satisfies SketchJson),
      );
    for (const key of ['a', 'b']) writeFileMaking(join(sketchDir, key, 'direction.component.ts'), drawnSource(key));
    const merge = () =>
      mergeSketch({
        designRoot,
        product: 'tomflix',
        sketch: 'elements-play-button',
        isRed: () => false,
        write: writeFileMaking,
      });

    writeSketch({ changed: ['series=alle'], unresolved: [], checkedAt: '1' });
    const notAdapted = merge();
    assert.equal(notAdapted.ok, false);
    assert.match((notAdapted as { reason: string }).reason, /passt der Agent ihn an/u);

    writeSketch({ changed: ['series=alle'], unresolved: ['series=alle series@390'], checkedAt: '1', adaptedAt: '2' });
    const adapted = merge();
    assert.equal(adapted.ok, false);
    assert.match((adapted as { reason: string }).reason, /„Gesehen, wieder bereit“ klicken, dann mergen/u);
    assert.equal(existsSync(join(designRoot, 'tomflix', 'elements', 'play-button')), false);
  });

  test('an SDK merge whose waiting consumer change cannot be read changes nothing', (t) => {
    const root = mkdtempSync(join(tmpdir(), 'studio-v2-merge-atomic-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const designRoot = designRootOf(join(root, 'sdk'));
    const consumer = { project: join(root, 'consumer'), product: 'tomflix' };
    const part = 'components/button';
    const sketch = 'components-button';
    const sketchDir = sketchDirOf(designRoot, 'sdk', sketch);
    const mergedDir = join(designRoot, 'sdk', 'merged-v2');
    const previous = drawnSource('previous').replace('et-variant-merge-previous', 'et-button');

    writeFileMaking(join(mergedDir, part, 'direction.component.ts'), previous);
    writeFileMaking(join(designRoot, 'sdk', 'merged-v2.json'), JSON.stringify({ [part]: { variant: 'a' } }));
    writeFileMaking(
      join(sketchDirOf(designRootOf(consumer.project), consumer.product, 'components-card'), 'sketch.json'),
      '{"target":"components/card","waitsFor":',
    );
    writeFileMaking(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({
        ...workOutChange({ b: { round: 'r1' } }),
        target: part,
        change: { part, notes: [] },
        status: 'ready',
        direction: { variant: 'b', decidedAt: '2026-12-09' },
        sdkFor: { ...consumer, part, sketch: 'components-card' },
      } satisfies SketchJson),
    );
    writeFileMaking(join(sketchDir, 'b', 'direction.component.ts'), drawnSource('b'));

    assert.throws(() =>
      mergeSketch({ designRoot, product: 'sdk', sketch, isRed: () => false, write: writeFileMaking }),
    );

    assert.equal(existsSync(join(sketchDir, 'sketch.json')), true);
    assert.equal(readFileSync(join(mergedDir, part, 'direction.component.ts'), 'utf8'), previous);
    assert.deepEqual(readJson(join(designRoot, 'sdk', 'merged-v2.json')), { [part]: { variant: 'a' } });
  });
});

describe('merge order', () => {
  const product = 'tomflix';

  const readySketch = (target: string, extra: Partial<SketchJson> = {}): SketchJson => ({
    target,
    status: 'ready',
    createdAt: '2026-12-10T10:00:00.000Z',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
    direction: { variant: 'a', decidedAt: '2026-12-10T11:00:00.000Z' },
    ...extra,
  });

  // B1487: a page checked against an open change of a part it imports merges only after that change.
  test('a page that uses an open change of a merged part merges only after the change', (context) => {
    const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-merge-order-')));
    context.after(() => rmSync(designRoot, { recursive: true, force: true }));
    const write = (path: string, text: string) => writeFileMaking(join(designRoot, product, path), text);
    write('components/site-header/direction.component.ts', emptyDirectionSource('et-site-header'));
    write('merged.json', JSON.stringify({ 'components/site-header': { variant: 'a' } }));
    write(
      'sketches/components-site-header/sketch.json',
      JSON.stringify(readySketch('components/site-header', { change: { part: 'components/site-header', notes: [] } })),
    );
    write('sketches/components-site-header/a/direction.component.ts', emptyDirectionSource('et-site-header-edit'));
    write('sketches/pages-home/sketch.json', JSON.stringify(readySketch('pages/home', { blocks: [] })));
    write(
      'sketches/pages-home/a/direction.component.ts',
      "import SiteHeader from '@design/components/site-header';\n" + emptyDirectionSource('et-pages-home-a'),
    );
    const merge = (sketch: string) =>
      mergeSketch({ designRoot, product, sketch, isRed: () => false, write: writeFileMaking });

    assert.deepEqual(merge('pages-home'), {
      ok: false,
      reason:
        'Erst components-site-header mergen: diese Skizze ist gegen die offene Änderung von ' +
        'components/site-header geprüft.',
    });
    assert.equal(merge('components-site-header').ok, true);
    assert.equal(existsSync(sketchDirOf(designRoot, product, 'components-site-header')), false);
    assert.equal(merge('pages-home').ok, true);
  });
});

describe('round floor', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'tomflix';
  const sketch = 'elements-round-floor';
  const write = writeFileMaking;

  const singleDirectionSketch = (context: { after: (fn: () => void) => void }) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-round-floor-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const json: SketchJson = {
      target: 'elements/round-floor',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    };

    write(join(dir, 'sketch.json'), JSON.stringify(json));
    write(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-round-floor-a'));

    return { designRoot, dir };
  };

  test('a round note on a one-direction round starts three directions', (context) => {
    const { designRoot, dir } = singleDirectionSketch(context);

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

    const json = readJson<SketchJson>(join(dir, 'sketch.json'));
    const added = Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2');

    assert.deepEqual(added.sort(), ['b', 'c', 'd']);
    assert.ok(added.every((key) => json.variantInfo?.[key]?.from === 'a'));
  });

  test('a direction note stays one to one', (context) => {
    const { designRoot, dir } = singleDirectionSketch(context);
    const on = { direction: 'a' };

    assert.deepEqual(writeNote({ designRoot, product, sketch, on, text: 'kleiner', write }), { ok: true });
    assert.deepEqual(startRound({ designRoot, product, sketch, write }), { ok: true });

    const json = readJson<SketchJson>(join(dir, 'sketch.json'));
    const added = Object.keys(json.variantInfo ?? {}).filter((key) => json.variantInfo?.[key]?.round === 'r2');

    assert.deepEqual(added, ['b']);
  });

  test('a round past the last free letter names the way out', (context) => {
    const { designRoot, dir } = singleDirectionSketch(context);
    const results = Array.from({ length: 9 }, (_, index) => {
      const result = startRound({ designRoot, product, sketch, note: `runde ${index + 2}`, write });
      const json = readJson<SketchJson>(join(dir, 'sketch.json'));

      write(join(dir, 'sketch.json'), JSON.stringify({ ...json, roundRequest: undefined }));
      for (const { id, note } of notesOf(designRoot, product)) {
        const addressed = { by: 'agent', reason: 'round', addressedAt: new Date().toISOString() };

        write(join(notesDirOf(designRoot, product), `${id}.json`), JSON.stringify({ ...note, addressed }));
      }

      return result;
    });

    assert.deepEqual(results.slice(0, 8), Array(8).fill({ ok: true }));
    assert.match(
      results[8]?.ok === false ? results[8].reason : '',
      /mergen; eine Notiz am gemergten Teil startet einen neuen Sketch/u,
    );
  });
});

describe('round picks', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'app-a';
  const sketch = 'elements-round-picks';
  const write = writeFileMaking;

  const pickedSketch = (context: { after: (fn: () => void) => void }, extra: Partial<SketchJson> = {}) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-round-picks-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const json: SketchJson = {
      target: 'elements/round-picks',
      status: 'in progress',
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
      direction: { variant: 'b', decidedAt: '2026-12-09T00:00:00.000Z' },
      ...extra,
    };

    write(join(dir, 'sketch.json'), JSON.stringify(json));
    for (const key of ['a', 'b', 'c'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-round-picks-${key}`));

    return { designRoot, file: join(dir, 'sketch.json') };
  };

  test('a new round after a pick keeps the pick in its round', (context) => {
    const { designRoot, file } = pickedSketch(context);

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

    const json = readJson<SketchJson>(file);
    assert.equal(json.direction, undefined);
    assert.deepEqual(roundPicksOf(json), { r1: 'b' });
  });

  test('a work-out round keeps b in round 1 and marks its copy in round 2', (context) => {
    const { designRoot, file } = pickedSketch(context, {
      mode: 'work-out',
      change: { part: 'elements/round-picks', notes: [] },
    });

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Etwas kleiner.', write }), { ok: true });

    const json = readJson<SketchJson>(file);
    assert.equal(json.direction?.variant, 'd');
    assert.deepEqual(roundPicksOf(json), { r1: 'b', r2: 'd' });
  });

  test('a round without a pick records none', (context) => {
    const { designRoot, file } = pickedSketch(context, { direction: undefined });

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

    assert.deepEqual(roundPicksOf(readJson<SketchJson>(file)), {});
  });

  test('after a new round, round 1 still lists its addressed note and the open notes stay empty', (context) => {
    const { designRoot } = pickedSketch(context);
    const project = join(designRoot, '..', '..');

    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alle zu laut', write }), { ok: true });

    const [{ id, note }] = notesOf(designRoot, product) as [ReturnType<typeof notesOf>[number]];
    write(
      join(notesDirOf(designRoot, product), `${id}.json`),
      JSON.stringify({ ...note, addressed: { by: 'agent', reason: 'round', addressedAt: note.createdAt } }),
    );

    const summary = readDesign(project).sketches.find(({ id }) => id === sketch);
    assert.deepEqual(summary?.notes, []);
    assert.deepEqual(
      summary?.addressedNotes.map(({ text, round }) => [text, round]),
      [['alle zu laut', 'r1']],
    );
  });

  test('a direction note the agent addressed without a round stays listed at its direction, marked addressed', (context) => {
    const { designRoot } = pickedSketch(context);
    const project = join(designRoot, '..', '..');
    const createdAt = '2026-12-09T17:18:28.512Z';

    write(
      join(notesDirOf(designRoot, product), '20261209T171828Z-3b7d.json'),
      JSON.stringify({
        part: 'elements/round-picks',
        sketch: { target: 'elements/round-picks', variant: 'a', whole: true },
        text: 'in selected ist hover und active kaum zu sehen',
        createdAt,
        addressed: { by: 'agent', reason: 'note', addressedAt: '2026-12-09T17:18:47.851Z' },
      }),
    );

    const summary = readDesign(project).sketches.find(({ id }) => id === sketch);
    assert.deepEqual(summary?.notes, []);
    assert.deepEqual(
      summary?.addressedNotes.map(({ text, direction, addressed }) => [text, direction, addressed]),
      [['in selected ist hover und active kaum zu sehen', 'a', { by: 'agent', reason: 'note' }]],
    );
    assert.deepEqual(summary?.addressedNotes.map(addressedNoteLabel), ['erledigt, a geändert']);
  });

  test('the foundations/colors note asking for more variants names the round it opened', (context) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-note-round-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    const designRoot = designRootOf(project);
    const product = 'product-a';
    const sketch = 'foundations-colors';
    const dir = sketchDirOf(designRoot, product, sketch);

    write(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target: 'foundations/colors',
        rounds: [{ key: 'r1' }, { key: 'r2' }],
        variantInfo: { a: { round: 'r1' }, b: { round: 'r2' }, c: { round: 'r2' }, d: { round: 'r2' } },
      }),
    );
    write(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-foundations-colors-a'));
    write(
      join(notesDirOf(designRoot, product), '20261209T204056Z-note.json'),
      JSON.stringify({
        part: 'foundations/colors',
        sketch: { target: 'foundations/colors', variant: 'a', whole: true },
        text: 'bitte mehr varianten',
        createdAt: '2026-12-09T20:40:56.000Z',
        addressed: { by: 'agent', reason: 'round', round: 'r2', addressedAt: '2026-12-09T20:41:00.000Z' },
      }),
    );

    const summary = readDesign(project).sketches.find(({ id }) => id === sketch);
    assert.deepEqual(summary?.addressedNotes.map(addressedNoteLabel), ['neue Runde r2: b, c, d']);
  });
});

describe('width picks', () => {
  const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
  const product = 'tomflix';
  const sketch = 'pages-width-picks';
  const write = writeFileMaking;

  const pageSketch = (context: { after: (fn: () => void) => void }, presets?: Record<string, object>) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-width-picks-')));
    context.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const dir = sketchDirOf(designRoot, product, sketch);
    const json: SketchJson = {
      target: 'pages/width-picks',
      status: 'in progress',
      brief: 'Die Startseite',
      rounds: [{ key: 'r1' }, { key: 'r2' }],
      variantInfo: {
        g: { round: 'r1' },
        h: { round: 'r1' },
        i: { round: 'r1' },
        j: { round: 'r2', from: 'g' },
        k: { round: 'r2', from: 'h' },
        l: { round: 'r2', from: 'i' },
      },
      picks: { r1: 'g' },
    };

    if (presets) write(join(designRoot, 'config.json'), JSON.stringify({ products: { [product]: { presets } } }));
    write(join(dir, 'sketch.json'), JSON.stringify(json));
    for (const key of ['g', 'h', 'i', 'j', 'k', 'l'])
      write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-width-picks-${key}`));

    return { designRoot, file: join(dir, 'sketch.json') };
  };

  const pick = (designRoot: string, direction: string, width?: string) =>
    pickDirection({ designRoot, product, sketch, direction, ...(width ? { width } : {}), write });

  test('a pick per width plus a note starts one direction that combines the picks', (context) => {
    const { designRoot, file } = pageSketch(context);

    assert.deepEqual(pick(designRoot, 'j', 'desktop'), { ok: true });
    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), {
      ok: false,
      reason: 'Erst für jede Breite eine Richtung wählen.',
    });
    assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
    assert.equal(readJson<SketchJson>(file).direction, undefined);
    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });

    const json = readJson<SketchJson>(file);
    assert.deepEqual(json.rounds?.at(-1)?.key, 'r3');
    assert.deepEqual(
      Object.entries(json.variantInfo ?? {})
        .filter(([, info]) => info.round === 'r3')
        .map(([key, info]) => [key, info.from]),
      [['a', 'j']],
    );
    assert.deepEqual(json.roundRequest?.widths, { phone: 'h', desktop: 'j' });
    assert.equal(json.widthPicks, undefined);
  });

  test('a whole pick replaces the picks per width, and one width keeps the single pick', (context) => {
    const { designRoot, file } = pageSketch(context);

    assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
    assert.deepEqual(pick(designRoot, 'k'), { ok: true });
    assert.equal(readJson<SketchJson>(file).widthPicks, undefined);
    assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');

    const single = pageSketch(context, { desktop: { width: 1440, height: 900 } });
    assert.deepEqual(
      pickDirection({ designRoot: single.designRoot, product, sketch, direction: 'j', width: 'desktop', write }),
      {
        ok: false,
        reason: 'Nur eine Seite in mehreren Breiten wird je Breite gewählt.',
      },
    );
  });

  test('a worked-out page keeps its pick when a width of an old round is picked', (context) => {
    const { designRoot, file } = pageSketch(context);
    write(
      file,
      JSON.stringify({
        ...readJson<SketchJson>(file),
        direction: { variant: 'k', decidedAt: 'x' },
        mode: 'work-out',
        status: 'ready',
      }),
    );

    assert.deepEqual(pick(designRoot, 'h', 'phone'), {
      ok: false,
      reason: 'Die Seite wird ausgearbeitet; ihre Wahl bleibt stehen.',
    });
    assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');
  });

  test('a combined page round accepts mode work-out', (context) => {
    const { designRoot, file } = pageSketch(context);
    const choose = (mode: string) => chooseSubSketchMode({ designRoot, product, sketch, mode, write });

    assert.deepEqual(choose('work-out'), { ok: false, reason: 'Dieser Sketch ist kein Teil und keine Änderung.' });
    assert.deepEqual(pick(designRoot, 'j', 'desktop'), { ok: true });
    assert.deepEqual(pick(designRoot, 'h', 'phone'), { ok: true });
    assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });
    write(file, JSON.stringify({ ...readJson<SketchJson>(file), roundRequest: undefined }));
    assert.deepEqual(choose('three-directions'), {
      ok: false,
      reason: 'Eine kombinierte Runde wird ausgearbeitet, oder eine Notiz startet noch eine Runde.',
    });
    assert.deepEqual(choose('work-out'), { ok: true });

    const json = readJson<SketchJson>(file);
    assert.equal(json.mode, 'work-out');
    assert.equal(json.direction?.variant, 'a');
    assert.deepEqual(choose('work-out'), { ok: false, reason: 'Der Weg für diesen Sketch ist schon gewählt.' });
  });

  // B1314: Tom picked i in phone and desktop on the blog and nothing went on until he picked i as a whole.
  test('the same direction of the last round in every width counts as its whole pick', (context) => {
    const { designRoot, file } = pageSketch(context);

    assert.deepEqual(pick(designRoot, 'k', 'phone'), { ok: true });
    assert.equal(readJson<SketchJson>(file).direction, undefined);
    assert.deepEqual(pick(designRoot, 'k', 'desktop'), { ok: true });
    assert.equal(readJson<SketchJson>(file).direction?.variant, 'k');
    assert.equal(readJson<SketchJson>(file).widthPicks, undefined);

    const older = pageSketch(context);
    assert.deepEqual(pick(older.designRoot, 'h', 'phone'), { ok: true });
    assert.deepEqual(pick(older.designRoot, 'h', 'desktop'), { ok: true });
    assert.equal(readJson<SketchJson>(older.file).direction, undefined);
    assert.deepEqual(readJson<SketchJson>(older.file).widthPicks, { phone: 'h', desktop: 'h' });
  });
});

describe('atomic writes', () => {
  const readerSource = `
const { parentPort, workerData } = require('node:worker_threads');
import(workerData.actions).then(({ readJson }) => {
  const stopAt = Date.now() + workerData.ms;
  let reads = 0;
  let partial = null;
  while (Date.now() < stopAt && !partial) {
    try {
      readJson(workerData.file);
      reads++;
    } catch (error) {
      if (error instanceof SyntaxError) partial = error.message;
    }
  }
  parentPort.postMessage({ reads, partial });
});
`;

  const sketchJson = {
    target: 'watchlist-button',
    change: { part: 'film-card', notes: ['n1'] },
    rounds: [{ directions: ['a'] }],
    variantInfo: { a: { round: 1, note: 'nachher a' } },
    status: 'in progress',
  };

  const resetAtomically = (file: string) => {
    writeFileSync(`${file}.reset`, JSON.stringify(sketchJson, null, 2) + '\n');
    renameSync(`${file}.reset`, file);
  };

  test('a reader never sees a half-written sketch.json while the server records "So ausarbeiten"', async () => {
    const designRoot = mkdtempSync(join(tmpdir(), 'sketch-write-race-'));
    const sketchDir = join(designRoot, 'tomflix', 'sketches', 'watchlist-button');
    const file = join(sketchDir, 'sketch.json');
    mkdirSync(sketchDir, { recursive: true });
    resetAtomically(file);

    try {
      const ms = 1000;
      const reader = new Worker(readerSource, {
        eval: true,
        workerData: { file, ms, actions: new URL('./sketch-actions.mts', import.meta.url).href },
      });
      const result = new Promise<{ reads: number; partial: string | null }>((done) => reader.once('message', done));
      let writes = 0;
      let finished = false;
      result.then(() => (finished = true));

      while (!finished) {
        resetAtomically(file);
        const chosen = chooseSubSketchMode({
          designRoot,
          product: 'tomflix',
          sketch: 'watchlist-button',
          mode: 'work-out',
          write: writeFileMaking,
        });
        assert.equal(chosen.ok, true);
        writes++;
        await new Promise((tick) => setImmediate(tick));
      }

      const { reads, partial } = await result;
      await reader.terminate();
      assert.equal(
        partial,
        null,
        `after ${writes} server writes and ${reads} whole reads, a reader parsed: ${partial}`,
      );
    } finally {
      rmSync(designRoot, { recursive: true, force: true });
    }
  });
});

describe('parent look', () => {
  const product = 'tomflix';
  const sketch = 'pages-catalog';

  const pageChange = (t: { after: (fn: () => void) => void }, json: SketchJson) => {
    const designRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sub-part-states-')));
    t.after(() => rmSync(designRoot, { recursive: true, force: true }));
    const dir = sketchDirOf(designRoot, product, sketch);
    writeFileMaking(
      join(dir, 'a', 'direction.component.ts'),
      emptyDirectionSource('et-catalog-a').replace('template: ``', 'template: `<main>Katalog</main>`'),
    );
    writeFileSync(join(dir, 'sketch.json'), JSON.stringify(json));
    return designRoot;
  };

  const workOutChange: SketchJson = {
    target: 'pages/catalog',
    mode: 'work-out',
    change: { part: 'pages/catalog', notes: [] },
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  };

  test('a page change Tom let work out without a pick is a parent look with direction a', (t) => {
    const designRoot = pageChange(t, workOutChange);

    assert.equal(parentLookOf(designRoot, product, sketch)?.direction, 'a');
  });

  test('a page change still in the mode choice is no parent look', (t) => {
    const designRoot = pageChange(t, { ...workOutChange, mode: undefined });

    assert.equal(parentLookOf(designRoot, product, sketch), null);
  });
});

test('the empty direction shell imports the SDK buttons only with the SDK base', () => {
  const sdk = emptyDirectionSource('et-a', undefined, true);
  const none = emptyDirectionSource('et-a', undefined, false);

  assert.match(sdk, /import \{ ButtonComponent, InputComponent \} from '@ethlete\/components';/u);
  assert.match(sdk, /imports: \[ButtonComponent, InputComponent\]/u);
  assert.doesNotMatch(none, /@ethlete|ButtonComponent|imports:/u);
  assert.match(none, /selector: 'et-a'/u);
});
