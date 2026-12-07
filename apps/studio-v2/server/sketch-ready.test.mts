import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { type SketchJson, readJson, sketchDirOf } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';

const sketchFixture = (context: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-ready-'));
  context.after(() => rmSync(designRoot, { recursive: true, force: true }));

  const product = 'tomflix';
  const sketch = 'suchleiste';
  const directory = sketchDirOf(designRoot, product, sketch);
  const file = join(directory, 'sketch.json');
  const options = {
    designRoot,
    product,
    sketch,
    isRed: () => false,
    typeErrorsOf: () => new Map<string, string>(),
    write: writeFileSync,
  };

  mkdirSync(directory, { recursive: true });

  const writeSketch = (json: SketchJson) => writeFileSync(file, JSON.stringify(json));
  writeSketch({ status: 'in progress' });

  const writeDirection = (direction: string, source: string) => {
    const directionDirectory = join(directory, direction);
    mkdirSync(directionDirectory, { recursive: true });
    writeFileSync(join(directionDirectory, 'direction.component.ts'), source);
  };

  return { directory, file, options, writeSketch, writeDirection };
};

test('refuses fixed colours in CSS declarations and lists each affected direction', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection(
    'a',
    "@Component({ template: `<div id='#abc'></div>`, styles: [`#abcdef { color: #e50914; }`, `.icon { fill: rgb(1 2 3); }`] })",
  );
  writeDirection('b', "@Component({ template: `<div style='color: #fff'></div>` })");

  assert.deepEqual(markReady(options), {
    ok: false,
    reason: [
      'Richtung a: feste Farben #e50914, rgb(1 2 3) - nimm Theme-Tokens.',
      'Richtung b: feste Farben #fff - nimm Theme-Tokens.',
    ].join('\n'),
  });
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('refuses a direction whose styles leave its own scope', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ encapsulation: ViewEncapsulation.None, styles: `.kopf { color: var(--x); }` })');
  writeDirection('b', '@Component({ styles: `::ng-deep .kopf { color: var(--x); }` })');
  writeDirection(
    'c',
    '@Component({ encapsulation: ViewEncapsulation.Emulated, styles: `.kopf { color: var(--x); }` })',
  );

  assert.deepEqual(markReady(options), {
    ok: false,
    reason: [
      'Richtung a: encapsulation ViewEncapsulation.None teilt Stile mit den anderen Richtungen - lass es weg.',
      'Richtung b: ::ng-deep teilt Stile mit den anderen Richtungen - lass es weg.',
    ].join('\n'),
  });
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('allows a colour inside a var fallback', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x, #fff); }` })');

  assert.deepEqual(markReady(options), { ok: true });
});

test('writes ready with the action JSON formatting when the CSS uses tokens', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  const json = { target: 'elements/suchleiste', status: 'in progress' };
  writeSketch(json);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x); color: rgb(var(--rgb) / 0.5); }` })');

  assert.deepEqual(markReady(options), { ok: true });
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify({ ...json, status: 'ready' }, null, 2) + '\n');
});

test('refuses a red direction', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x); }` })');

  assert.deepEqual(markReady({ ...options, isRed: (direction) => direction === 'a' }), {
    ok: false,
    reason: 'Richtung a lässt sich nicht übersetzen.',
  });
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('checks directions in the last round only', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  writeSketch({ rounds: [{ key: 'r1' }, { key: 'r2' }], variantInfo: { a: { round: 'r1' }, b: { round: 'r2' } } });
  writeDirection('a', '@Component({ styles: `.icon { fill: #fff; }` })');
  writeDirection('b', '@Component({ styles: `.icon { fill: var(--x); }` })');
  const checked: string[] = [];

  assert.deepEqual(
    markReady({
      ...options,
      isRed: (direction) => {
        checked.push(direction);
        return direction === 'a';
      },
    }),
    { ok: true },
  );
  assert.deepEqual(checked, ['b']);
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('refuses the fixed colour in direction a from the real agent output', (context) => {
  const { directory, file, options } = sketchFixture(context);
  cpSync(join(import.meta.dirname, '__fixtures__/suchleiste'), directory, { recursive: true });

  const result = markReady(options);

  assert.equal(result.ok, false);
  assert.match(result.reason, /^Richtung a: feste Farben [^\n]*#e50914/mu);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('refuses a direction with a type error and names its line', (context) => {
  const { directory, file, options, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.a { color: var(--et-surface-color); }` })');
  writeDirection('b', '@Component({ styles: `.b { color: var(--et-surface-color); }` })');
  const checked: string[][] = [];
  const typeErrorsOf = (files: string[]) => {
    checked.push(files);
    return new Map([[join(directory, 'b', 'direction.component.ts'), "in Zeile 3: Cannot find name 'x'."]]);
  };

  assert.deepEqual(markReady({ ...options, typeErrorsOf }), {
    ok: false,
    reason: "Richtung b: Typfehler in Zeile 3: Cannot find name 'x'.",
  });
  assert.deepEqual(checked, [['a', 'b'].map((key) => join(directory, key, 'direction.component.ts'))]);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});
