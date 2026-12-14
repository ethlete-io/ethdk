import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { currentStepsOf } from '../src/app/progress/current-steps.mts';
import { createSketch } from '../agent/commands/create.mjs';
import { partHashOf } from './sketch-actions.mts';
import { DONE_STEP, sketchProgress } from './sketch-progress.mts';
import { readDesign } from './sketch-store.mts';

test('directions drawn at the same time stay in the order a, b, c and are all current', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');

  try {
    for (const key of ['a', 'b', 'c']) mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(sketchFile, JSON.stringify({ status: 'in progress', variantInfo: { a: {}, b: {}, c: {} } }));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('product-a', 'foundations-colors', sketchFile);

    for (const key of ['a', 'b', 'c', 'b', 'c', 'a']) {
      const entry = join(sketchDir, key, 'direction.component.ts');
      writeFileSync(entry, `export default class ${key.toUpperCase()} {}`);
      await progress.changed(entry);
    }

    const { steps } = progress.stateOf('product-a', 'foundations-colors');
    assert.deepEqual(steps, ['zeichnet a', 'zeichnet b', 'zeichnet c']);
    assert.deepEqual(currentStepsOf(steps), { earlier: [], current: steps });
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('only the latest step is current when it differs from the steps before it', () => {
  assert.deepEqual(currentStepsOf(['startet Runde 2', 'zeichnet a', 'zeichnet b', 'fixt Fehler in c']), {
    earlier: ['startet Runde 2', 'zeichnet a', 'zeichnet b'],
    current: ['fixt Fehler in c'],
  });
});

test('after "Erst 3 Richtungen" a sub-sketch names only the new directions as drawn, not the kept a', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'blog', 'sketches', 'elements-portrait');
  const sketchFile = join(sketchDir, 'sketch.json');
  const sketchOf = (keys: string[], mode?: string) =>
    JSON.stringify({
      status: 'in progress',
      parent: 'pages-home',
      mode,
      variantInfo: Object.fromEntries(keys.map((key) => [key, {}])),
    });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(sketchFile, sketchOf(['a']));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('blog', 'elements-portrait', sketchFile);

    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    await progress.changed(join(sketchDir, 'a', 'direction.component.ts'));

    const chosen = sketchOf(['a', 'b', 'c', 'd'], 'three-directions');
    progress.own(sketchFile, chosen);
    writeFileSync(sketchFile, chosen);
    await progress.changed(sketchFile);

    assert.deepEqual(progress.stateOf('blog', 'elements-portrait').steps, ['zeichnet b', 'zeichnet c', 'zeichnet d']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a change that chooses three directions names a, b and c as drawn, the kept a included', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'app-a', 'sketches', 'components-hero-banner');
  const sketchFile = join(sketchDir, 'sketch.json');
  const sketchOf = (keys: string[], mode?: string) =>
    JSON.stringify({
      status: 'in progress',
      mode,
      variantInfo: Object.fromEntries(keys.map((key) => [key, {}])),
    });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(sketchFile, sketchOf(['a']));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('app-a', 'components-hero-banner', sketchFile);

    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    await progress.changed(join(sketchDir, 'a', 'direction.component.ts'));

    const chosen = sketchOf(['a', 'b', 'c'], 'three-directions');
    progress.own(sketchFile, chosen);
    writeFileSync(sketchFile, chosen);
    await progress.changed(sketchFile);

    assert.deepEqual(progress.stateOf('app-a', 'components-hero-banner').steps, [
      'zeichnet a',
      'zeichnet b',
      'zeichnet c',
    ]);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('after "So ausarbeiten" a sub-sketch names a as drawn at once, before the agent writes', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'blog', 'sketches', 'elements-portrait');
  const sketchFile = join(sketchDir, 'sketch.json');
  const sketchOf = (mode?: string) =>
    JSON.stringify({ status: 'in progress', parent: 'pages-home', mode, variantInfo: { a: {} } });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(sketchFile, sketchOf());
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('blog', 'elements-portrait', sketchFile);

    const chosen = sketchOf('work-out');
    progress.own(sketchFile, chosen);
    writeFileSync(sketchFile, chosen);
    await progress.changed(sketchFile);

    assert.deepEqual(progress.stateOf('blog', 'elements-portrait').steps, ['zeichnet a']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a direction written after ready shows the agent working again, not waiting', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const progressOf = () =>
    readDesign(projectRoot, progress).sketches.find(({ id }) => id === 'foundations-colors')?.progress;
  const sketch = (status: string, readyAt?: string) =>
    JSON.stringify({ status, readyAt, target: 'foundations/colors', variantInfo: { a: {}, b: {}, c: {} } });
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    for (const key of ['a', 'c']) mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    writeFileSync(sketchFile, sketch('in progress'));
    progress.know('product-a', 'foundations-colors', sketchFile);
    writeFileSync(sketchFile, sketch('ready', '2026-12-09T10:00:00.000Z'));
    await progress.changed(sketchFile);
    assert.deepEqual(progressOf(), [DONE_STEP]);

    writeFileSync(join(sketchDir, 'c', 'direction.component.ts'), 'export default class C {}');
    await progress.changed(join(sketchDir, 'c', 'direction.component.ts'));
    assert.deepEqual(progressOf(), ['zeichnet c']);

    writeFileSync(sketchFile, sketch('ready', '2026-12-09T11:00:00.000Z'));
    await progress.changed(sketchFile);
    assert.deepEqual(progressOf(), [DONE_STEP]);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a sketch.json write after a direction drawn past ready keeps "zeichnet c" until ready runs again', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const readyAt = new Date(Date.now() - 60_000).toISOString();
  const sketch = (description: string) =>
    JSON.stringify({
      status: 'ready',
      readyAt,
      target: 'foundations/colors',
      variantInfo: { a: {}, b: {}, c: { description } },
    });
  const progressIn = (tracker: ReturnType<typeof sketchProgress>) =>
    readDesign(projectRoot, tracker).sketches.find(({ id }) => id === 'foundations-colors')?.progress;
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    for (const key of ['a', 'c']) mkdirSync(join(sketchDir, key), { recursive: true });
    const older = new Date(Date.now() - 120_000);
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    utimesSync(join(sketchDir, 'a', 'direction.component.ts'), older, older);
    writeFileSync(sketchFile, sketch('Kühl'));
    progress.know('product-a', 'foundations-colors', sketchFile);
    assert.deepEqual(progressIn(progress), [DONE_STEP]);

    writeFileSync(join(sketchDir, 'c', 'direction.component.ts'), 'export default class C {}');
    await progress.changed(join(sketchDir, 'c', 'direction.component.ts'));
    writeFileSync(sketchFile, sketch('Warm'));
    await progress.changed(sketchFile);
    assert.deepEqual(progressIn(progress), ['zeichnet c']);

    const restarted = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    restarted.know('product-a', 'foundations-colors', sketchFile);
    assert.deepEqual(progressIn(restarted), ['zeichnet c']);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a direction the tool copies is red when it does not compile', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'components-card');
  const entry = join(sketchDir, 'd', 'direction.component.ts');
  const content = 'export default class D { broken: number = "a"; }';
  const progress = sketchProgress({ designRoot, compiles: (file) => Promise.resolve(file !== entry) });

  try {
    mkdirSync(join(sketchDir, 'd'), { recursive: true });
    progress.own(entry, content);
    writeFileSync(entry, content);
    await progress.changed(entry);

    assert.equal(progress.stateOf('product-a', 'components-card').isRed('d'), true);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a new sketch with the id of a removed one starts without its steps and red directions', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'components-card');
  const sketchFile = join(sketchDir, 'sketch.json');
  const entry = join(sketchDir, 'c', 'direction.component.ts');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(false) });
  const stateOf = () => progress.stateOf('product-a', 'components-card');

  try {
    mkdirSync(join(sketchDir, 'c'), { recursive: true });
    writeFileSync(entry, 'export default class C { broken: number = "a"; }');
    await progress.changed(entry);
    assert.equal(stateOf().isRed('c'), true);

    rmSync(sketchDir, { recursive: true, force: true });
    await progress.changed(sketchDir);

    const content = JSON.stringify({ status: 'in progress', target: 'components/card', variantInfo: {} });

    mkdirSync(sketchDir, { recursive: true });
    progress.own(sketchFile, content);
    writeFileSync(sketchFile, content);
    await progress.changed(sketchFile);

    assert.equal(stateOf().isRed('c'), false);
    assert.deepEqual(stateOf().steps, []);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('an addressed note on a sketch that is not ready keeps the line off the done state', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const noteFile = join(designRoot, 'product-a', 'comments', 'n1.json');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    mkdirSync(join(noteFile, '..'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    writeFileSync(
      sketchFile,
      JSON.stringify({ status: 'in progress', target: 'foundations/colors', variantInfo: { a: {} } }),
    );
    progress.know('product-a', 'foundations-colors', sketchFile);
    writeFileSync(
      noteFile,
      JSON.stringify({
        text: 'Wärmer',
        createdAt: '2026-12-10T10:00:00.000Z',
        sketch: { target: 'foundations/colors' },
        addressed: { by: 'agent', at: '2026-12-10T10:01:00.000Z' },
      }),
    );
    await progress.changed(noteFile);

    assert.deepEqual(
      readDesign(projectRoot, progress).sketches.find(({ id }) => id === 'foundations-colors')?.progress,
      ['baut Feedback ein'],
    );
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a direction write the watcher reports only after ready, but made before it, is no drawing', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const entry = join(sketchDir, 'b', 'direction.component.ts');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
  const sketch = (status: string, readyAt?: string) =>
    JSON.stringify({ status, readyAt, target: 'foundations/colors', variantInfo: { a: {}, b: {} } });

  try {
    mkdirSync(join(sketchDir, 'b'), { recursive: true });
    writeFileSync(sketchFile, sketch('in progress'));
    progress.know('product-a', 'foundations-colors', sketchFile);
    writeFileSync(entry, 'export default class B {}');
    utimesSync(entry, new Date('2026-12-09T09:59:59.000Z'), new Date('2026-12-09T09:59:59.000Z'));
    writeFileSync(sketchFile, sketch('ready', '2026-12-09T10:00:00.000Z'));
    await progress.changed(sketchFile);
    await progress.changed(entry);

    assert.deepEqual(
      readDesign(projectRoot, progress).sketches.find(({ id }) => id === 'foundations-colors')?.progress,
      [DONE_STEP],
    );
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('the import of a sub-sketch into the ready parent is no drawing, also after a restart', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketches = join(designRoot, 'product-a', 'sketches');
  const parentFile = join(sketches, 'pages-ueber-uns', 'sketch.json');
  const childFile = join(sketches, 'components-gallery', 'sketch.json');
  const readyAt = new Date(Date.now() - 60_000).toISOString();
  const progressIn = (tracker: ReturnType<typeof sketchProgress>) =>
    readDesign(projectRoot, tracker).sketches.find(({ id }) => id === 'pages-ueber-uns')?.progress;
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    for (const key of ['a', 'c']) mkdirSync(join(sketches, 'pages-ueber-uns', key), { recursive: true });
    mkdirSync(join(sketches, 'components-gallery', 'a'), { recursive: true });
    const older = new Date(Date.now() - 120_000);
    const parentEntry = join(sketches, 'pages-ueber-uns', 'c', 'direction.component.ts');
    writeFileSync(parentEntry, 'export default class C {}');
    utimesSync(parentEntry, older, older);
    writeFileSync(
      parentFile,
      JSON.stringify({ status: 'ready', readyAt, target: 'pages/ueber-uns', variantInfo: { a: {}, c: {} } }),
    );
    progress.know('product-a', 'pages-ueber-uns', parentFile);
    assert.deepEqual(progressIn(progress), [DONE_STEP]);

    writeFileSync(
      childFile,
      JSON.stringify({
        status: 'in progress',
        parent: { sketch: 'pages-ueber-uns', direction: 'c' },
        target: 'components/gallery',
        variantInfo: { a: {} },
      }),
    );
    await progress.changed(childFile);
    writeFileSync(parentEntry, "import { Gallery } from '@design/components/gallery';\nexport default class C {}");
    await progress.changed(parentEntry);
    assert.deepEqual(progressIn(progress), [DONE_STEP]);

    const restarted = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    restarted.know('product-a', 'pages-ueber-uns', parentFile);
    restarted.know('product-a', 'components-gallery', childFile);
    assert.deepEqual(progressIn(restarted), [DONE_STEP]);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a note closed by hand on a sketch that is not ready leaves the line on the next step, not the last action', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const noteFile = join(designRoot, 'product-a', 'comments', 'n1.json');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
  const note = { text: 'Wärmer', createdAt: '2026-12-10T10:00:00.000Z', sketch: { target: 'foundations/colors' } };
  const progressOf = () =>
    readDesign(projectRoot, progress).sketches.find(({ id }) => id === 'foundations-colors')?.progress;

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    mkdirSync(join(noteFile, '..'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    writeFileSync(
      sketchFile,
      JSON.stringify({ status: 'in progress', target: 'foundations/colors', variantInfo: { a: {} } }),
    );
    progress.know('product-a', 'foundations-colors', sketchFile);
    await progress.changed(join(sketchDir, 'a', 'direction.component.ts'));
    writeFileSync(noteFile, JSON.stringify(note));
    await progress.changed(noteFile);
    writeFileSync(
      noteFile,
      JSON.stringify({ ...note, resolved: { by: 'user', resolvedAt: '2026-12-10T10:02:00.000Z' } }),
    );
    await progress.changed(noteFile);
    await progress.changed(noteFile);

    assert.deepEqual(progressOf(), ['zeichnet a', 'wartet auf ready']);

    await progress.changed(join(sketchDir, 'a', 'direction.component.ts'));
    assert.deepEqual(progressOf(), ['zeichnet a']);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a note closed by hand on a ready sketch keeps the line done', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'foundations-colors');
  const sketchFile = join(sketchDir, 'sketch.json');
  const noteFile = join(designRoot, 'product-a', 'comments', 'n1.json');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    mkdirSync(join(noteFile, '..'), { recursive: true });
    writeFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'export default class A {}');
    writeFileSync(
      sketchFile,
      JSON.stringify({
        status: 'ready',
        readyAt: new Date(Date.now() + 60_000).toISOString(),
        target: 'foundations/colors',
        variantInfo: { a: {} },
      }),
    );
    progress.know('product-a', 'foundations-colors', sketchFile);
    writeFileSync(
      noteFile,
      JSON.stringify({
        text: 'Wärmer',
        createdAt: '2026-12-10T10:00:00.000Z',
        sketch: { target: 'foundations/colors' },
        resolved: { by: 'user', resolvedAt: '2026-12-10T10:02:00.000Z' },
      }),
    );
    await progress.changed(noteFile);

    assert.deepEqual(
      readDesign(projectRoot, progress).sketches.find(({ id }) => id === 'foundations-colors')?.progress,
      [DONE_STEP],
    );
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a ready sketch that a merge sets checking shows the comparison, not its old drawing, also after a restart', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'pages-ueber-uns');
  const sketchFile = join(sketchDir, 'sketch.json');
  const ready = {
    status: 'ready',
    readyAt: new Date(Date.now() - 60_000).toISOString(),
    target: 'pages/ueber-uns',
    variantInfo: { c: {} },
  };
  const progressIn = (tracker: ReturnType<typeof sketchProgress>) =>
    readDesign(projectRoot, tracker).sketches.find(({ id }) => id === 'pages-ueber-uns')?.progress;
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    mkdirSync(join(sketchDir, 'c'), { recursive: true });
    writeFileSync(join(sketchDir, 'c', 'direction.component.ts'), 'export default class C {}');
    writeFileSync(sketchFile, JSON.stringify(ready));
    progress.know('product-a', 'pages-ueber-uns', sketchFile);
    assert.deepEqual(progressIn(progress), ['zeichnet c']);

    writeFileSync(
      sketchFile,
      JSON.stringify({
        ...ready,
        status: 'checking',
        checkingFor: { part: 'components/site-header', at: ready.readyAt },
      }),
    );
    await progress.changed(sketchFile);
    assert.deepEqual(progressIn(progress), ['Studio vergleicht']);

    const restarted = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    restarted.know('product-a', 'pages-ueber-uns', sketchFile);
    assert.deepEqual(progressIn(restarted), ['Studio vergleicht']);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a new round comes first, a copy waits until it is drawn, and a direction written before its round is not named', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'pages-leistungen');
  const sketchFile = join(sketchDir, 'sketch.json');
  const entryOf = (key: string) => join(sketchDir, key, 'direction.component.ts');
  const write = (key: string, body: string) => {
    mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(entryOf(key), body);
  };
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    mkdirSync(sketchDir, { recursive: true });
    writeFileSync(sketchFile, JSON.stringify({ status: 'in progress', variantInfo: { a: {}, b: {}, c: {} } }));
    progress.know('product-a', 'pages-leistungen', sketchFile);

    write('d', 'export default class A {}');
    await progress.changed(entryOf('d'));
    assert.deepEqual(progress.stateOf('product-a', 'pages-leistungen').steps, []);
    write('e', 'export default class A {}');
    write('f', 'export default class A {}');
    const copied = { round: 'r2', from: 'a' };
    writeFileSync(
      sketchFile,
      JSON.stringify({
        status: 'in progress',
        rounds: [
          { key: 'r1', title: 'Runde 1', note: '' },
          { key: 'r2', title: 'Runde 2', note: '' },
        ],
        variantInfo: {
          a: {},
          b: {},
          c: {},
          d: { ...copied, copyHash: partHashOf(join(sketchDir, 'd')) },
          e: { ...copied, copyHash: partHashOf(join(sketchDir, 'e')) },
          f: { ...copied, copyHash: partHashOf(join(sketchDir, 'f')) },
        },
      }),
    );
    await progress.changed(sketchFile);
    await progress.changed(entryOf('e'));
    await progress.changed(entryOf('f'));
    assert.deepEqual(progress.stateOf('product-a', 'pages-leistungen').steps, ['startet Runde 2']);

    write('e', 'export default class E {}');
    await progress.changed(entryOf('e'));

    assert.deepEqual(progress.stateOf('product-a', 'pages-leistungen').steps, ['startet Runde 2', 'zeichnet e']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a direction file that lands before its sketch.json exists is no stroke', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'pages-leistungen');
  const entry = join(sketchDir, 'a', 'direction.component.ts');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(entry, 'export default class A {}');
    await progress.changed(entry);

    assert.deepEqual(progress.stateOf('product-a', 'pages-leistungen').steps, []);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('a sub-sketch the agent just created shows no stroke while its direction a is still the untouched copy', async () => {
  const projectRoot = mkdtempSync(join(tmpdir(), 'studio-progress-'));
  const designRoot = join(projectRoot, '.ethlete', 'design');
  const productDir = join(designRoot, 'product-a');
  const sketchDir = join(productDir, 'sketches', 'elements-badge');
  const entryOf = (key: string) => join(sketchDir, key, 'direction.component.ts');
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
  const merged = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-01-01T00:00:00.000Z' };

  try {
    for (const part of ['foundations/typography', 'components/hero']) {
      mkdirSync(join(productDir, part), { recursive: true });
      writeFileSync(
        join(productDir, part, 'direction.component.ts'),
        "@Component({ selector: 'et-hero', template: '<h1>Hero</h1>', styles: `h1 { color: red; }` })\nexport default class Hero {}\n",
      );
    }
    writeFileSync(
      join(productDir, 'merged.json'),
      JSON.stringify({
        'foundations/typography': { ...merged, hash: 'x' },
        'components/hero': { ...merged, hash: 'y' },
      }),
    );

    mock.method(console, 'log', () => undefined);
    await createSketch({
      designRoot,
      project: projectRoot,
      product: 'product-a',
      layer: 'elements',
      name: 'badge',
      parent: 'components-hero',
    });
    mock.restoreAll();

    await progress.changed(join(sketchDir, 'sketch.json'));
    await progress.changed(entryOf('a'));
    assert.deepEqual(progress.stateOf('product-a', 'elements-badge').steps, []);

    writeFileSync(entryOf('a'), 'export default class Badge {}');
    await progress.changed(entryOf('a'));
    assert.deepEqual(progress.stateOf('product-a', 'elements-badge').steps, ['zeichnet a']);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
  }
});

test('a sketch the agent just created names each of its directions as drawn until the agent describes it and writes the file', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'elements-search');
  const sketchFile = join(sketchDir, 'sketch.json');
  const sketch = (variantInfo: Record<string, object>) =>
    JSON.stringify({ target: 'elements/search', status: 'in progress', rounds: [{ key: 'r1' }], variantInfo });
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });

  try {
    for (const key of ['a', 'b', 'c']) {
      mkdirSync(join(sketchDir, key), { recursive: true });
      writeFileSync(join(sketchDir, key, 'direction.component.ts'), 'export default class Empty {}');
    }
    writeFileSync(sketchFile, sketch({ a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } }));
    await progress.changed(sketchFile);
    assert.deepEqual(progress.stateOf('product-a', 'elements-search').steps, [
      'zeichnet a',
      'zeichnet b',
      'zeichnet c',
    ]);

    writeFileSync(
      sketchFile,
      sketch({ a: { round: 'r1' }, b: { round: 'r1', description: 'Schmal', cost: 'klein' }, c: { round: 'r1' } }),
    );
    await progress.changed(sketchFile);
    assert.deepEqual(progress.stateOf('product-a', 'elements-search').steps, [
      'zeichnet a',
      'zeichnet b',
      'zeichnet c',
    ]);

    const entry = join(sketchDir, 'b', 'direction.component.ts');
    writeFileSync(entry, 'export default class B {}');
    await progress.changed(entry);
    assert.deepEqual(progress.stateOf('product-a', 'elements-search').steps, ['zeichnet a', 'zeichnet c']);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('the steps of a stopped agent end, and the session watch reports the stop', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'pages-start');
  const sketchFile = join(sketchDir, 'sketch.json');
  let runs = true;

  try {
    for (const key of ['a', 'b']) mkdirSync(join(sketchDir, key), { recursive: true });
    writeFileSync(sketchFile, JSON.stringify({ status: 'in progress', variantInfo: { a: {}, b: {} } }));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true), agentRuns: () => runs });
    progress.know('product-a', 'pages-start', sketchFile);
    for (const key of ['a', 'b']) {
      const entry = join(sketchDir, key, 'direction.component.ts');
      writeFileSync(entry, `export default class ${key.toUpperCase()} {}`);
      await progress.changed(entry);
    }
    const changes = mock.fn();
    const stop = progress.watchSession(changes, 5);

    assert.deepEqual(progress.stateOf('product-a', 'pages-start').steps, ['zeichnet a', 'zeichnet b']);
    runs = false;
    await new Promise((done) => setTimeout(done, 30));
    stop();

    assert.deepEqual(progress.stateOf('product-a', 'pages-start').steps, []);
    assert.equal(changes.mock.callCount(), 1);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('"zeichnet a" stays after the description is written and ends when direction.component.ts exists', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-progress-'));
  const sketchDir = join(designRoot, 'product-a', 'sketches', 'elements-badge');
  const sketchFile = join(sketchDir, 'sketch.json');
  const entry = join(sketchDir, 'a', 'direction.component.ts');
  const sketch = (variant: object) => JSON.stringify({ status: 'in progress', variantInfo: { a: variant } });
  const stepsOf = (tracker: ReturnType<typeof sketchProgress>) => tracker.stateOf('product-a', 'elements-badge').steps;

  try {
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(sketchFile, sketch({}));
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    progress.know('product-a', 'elements-badge', sketchFile);

    const draft = join(sketchDir, 'a', 'notes.txt');
    writeFileSync(draft, 'draft');
    await progress.changed(draft);
    assert.deepEqual(stepsOf(progress), ['zeichnet a']);

    writeFileSync(sketchFile, sketch({ description: 'Schmal', cost: 'klein' }));
    await progress.changed(sketchFile);
    assert.deepEqual(stepsOf(progress), ['zeichnet a']);

    writeFileSync(entry, 'export default class A {}');
    await progress.changed(entry);
    assert.deepEqual(stepsOf(progress), []);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});

test('"zeichnet a" of a just created sketch stays after the description when the watcher reports the created files late', async () => {
  for (const sketchJsonFirst of [false, true]) {
    const projectRoot = mkdtempSync(join(tmpdir(), 'studio-progress-'));
    const designRoot = join(projectRoot, '.ethlete', 'design');
    const sketchDir = join(designRoot, 'product-a', 'sketches', 'elements-agent-suche');
    const sketchFile = join(sketchDir, 'sketch.json');
    const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
    const stepsOf = () => progress.stateOf('product-a', 'elements-agent-suche').steps;

    try {
      mkdirSync(join(designRoot, 'product-a'), { recursive: true });
      mock.method(console, 'log', () => undefined);
      await createSketch({
        designRoot,
        project: projectRoot,
        product: 'product-a',
        layer: 'elements',
        name: 'agent-suche',
      });
      mock.restoreAll();

      if (sketchJsonFirst) await progress.changed(sketchFile);
      for (const key of ['a', 'b', 'c']) await progress.changed(join(sketchDir, key, 'direction.component.ts'));
      if (!sketchJsonFirst) await progress.changed(sketchFile);
      assert.deepEqual(stepsOf(), ['zeichnet a', 'zeichnet b', 'zeichnet c']);

      const json = JSON.parse(readFileSync(sketchFile, 'utf8'));
      json.variantInfo.a = { ...json.variantInfo.a, description: 'Schmal', cost: 'klein' };
      writeFileSync(sketchFile, JSON.stringify(json));
      await progress.changed(sketchFile);
      assert.deepEqual(stepsOf(), ['zeichnet a', 'zeichnet b', 'zeichnet c'], `sketch.json first: ${sketchJsonFirst}`);

      const entry = join(sketchDir, 'a', 'direction.component.ts');
      writeFileSync(entry, 'export default class Suche {}');
      const drawnAt = new Date(Date.parse(json.createdAt) + 1000);
      utimesSync(entry, drawnAt, drawnAt);
      await progress.changed(entry);
      assert.deepEqual(stepsOf(), ['zeichnet b', 'zeichnet c']);
    } finally {
      mock.restoreAll();
      rmSync(projectRoot, { recursive: true, force: true });
    }
  }
});
