import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test, type TestContext } from 'node:test';
import { themeCssModuleOf, themeVarsFromCss, themeVarsOf } from './product-theme.mts';
import {
  chooseSubSketchMode,
  partHashOf,
  readJson,
  settleBaseCaseChange,
  sketchDirOf,
  type SketchJson,
  startRound,
  writeFileMaking,
} from './sketch-actions.mts';
import { withPageProposals } from './page-foundations.fixture.mts';
import { markUsersChecking } from './sketch-checking.mts';
import { layoutEntriesOf } from './sketch-clipped.mts';
import { markReady } from './sketch-ready.mts';
import { readDesign } from './sketch-store.mts';
import { takeSketchCases } from './sketch-recheck.mts';
import { typeErrorsOf } from './sketch-typecheck.mts';

const workspaceRoot = join(import.meta.dirname, '..', '..', '..');
const noThemeVars = { defined: new Set<string>(), channels: new Set<string>() };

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
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: noThemeVars,
    write: writeFileSync,
  };

  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );

  const writeSketch = (json: SketchJson) => writeFileSync(file, JSON.stringify(json));
  writeSketch({ status: 'in progress' });

  const writeDirection = (direction: string, source: string) => {
    const directionDirectory = join(directory, direction);
    mkdirSync(directionDirectory, { recursive: true });
    writeFileSync(join(directionDirectory, 'direction.component.ts'), source);
  };

  const mergeThemePart = () => {
    const part = join(designRoot, product, 'foundations', 'colors');
    mkdirSync(part, { recursive: true });
    writeFileSync(join(part, 'direction.component.ts'), 'export const themes = { colorThemes: [] };');
    writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/colors': { variant: 'a' } }));
  };

  return { directory, file, options, designRoot, product, writeSketch, writeDirection, mergeThemePart };
};

test('the Radwerk 10 table rechecks its deferred contrast after the colours merge, even with identical pictures', (context) => {
  const { directory, file, options, designRoot, product, writeSketch, writeDirection, mergeThemePart } =
    sketchFixture(context);
  const source = readFileSync(
    new URL('./__fixtures__/radwerk-10/auftrag-tabelle-pre-colours.ts.txt', import.meta.url),
    'utf8',
  );
  const layout = layoutEntriesOf([
    { kind: 'contrast', label: 'span "Fertig" 4:1 (braucht 4.5:1)', colourTheme: 'et-color--success' },
  ]);
  writeSketch({
    status: 'in progress',
    target: 'components/auftrag-tabelle',
    direction: { variant: 'a', decidedAt: '' },
  });
  writeDirection('a', source);

  const before = markReady({ ...options, layoutOf: () => layout });
  assert.equal(before.ok, true, before.ok ? '' : before.reason);
  assert.ok(before.hints.some((hint) => /Fertig.*4:1.*et-color--success/u.test(hint)));
  assert.equal(readJson<SketchJson>(file).deferredThemeContrast, true);

  const pictures = { phone: 'unchanged' };
  writeFileSync(join(directory, 'case-fingerprints.json'), JSON.stringify(pictures));
  mergeThemePart();
  assert.deepEqual(markUsersChecking(designRoot, product, 'foundations/colors'), [options.sketch]);
  assert.equal(takeSketchCases(designRoot, product, options.sketch, pictures).kind, 'rechecked');
  assert.equal(readJson<SketchJson>(file).status, 'checking');

  const after = markReady({ ...options, layoutOf: () => layout });
  assert.equal(after.ok, false);
  assert.match(after.reason, /Kontrast unter WCAG AA: span "Fertig" 4:1/u);
  assert.equal(readJson<SketchJson>(file).recheck?.adaptedAt, undefined);

  const passing = markReady(options);
  assert.equal(passing.ok, true, passing.ok ? '' : passing.reason);
  assert.equal(readJson<SketchJson>(file).deferredThemeContrast, undefined);
  assert.ok(readJson<SketchJson>(file).recheck?.adaptedAt);
});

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

test('names the hints of a direction under the blocks when it refuses', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.icon { color: #e50914; }` })');
  writeDirection('b', '@Component({ styles: `::ng-deep .kopf { color: var(--x); }` })');

  assert.deepEqual(markReady(options), {
    ok: false,
    reason: 'Richtung a: feste Farben #e50914 - nimm Theme-Tokens.',
    hints: ['Richtung b: ::ng-deep teilt Stile mit den anderen Richtungen - lass es weg.'],
  });
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('hints a direction whose styles leave its own scope and still marks it ready', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ encapsulation: ViewEncapsulation.None, styles: `.kopf { color: var(--x); }` })');
  writeDirection('b', '@Component({ styles: `::ng-deep .kopf { color: var(--x); }` })');
  writeDirection(
    'c',
    '@Component({ encapsulation: ViewEncapsulation.Emulated, styles: `.kopf { color: var(--x); }` })',
  );

  assert.deepEqual(markReady(options), {
    ok: true,
    hints: [
      'Richtung a: encapsulation ViewEncapsulation.None teilt Stile mit den anderen Richtungen - lass es weg.',
      'Richtung b: ::ng-deep teilt Stile mit den anderen Richtungen - lass es weg.',
    ],
  });
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('allows a colour inside a var fallback', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x, #fff); }` })');

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

test('writes ready with the action JSON formatting when the CSS uses tokens', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  const json = { target: 'elements/suchleiste', status: 'in progress' };
  writeSketch(json);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x); color: rgb(var(--rgb) / 0.5); }` })');

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
  const { readyAt } = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(Number.isFinite(Date.parse(readyAt)));
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify({ ...json, status: 'ready', readyAt }, null, 2) + '\n');
});

test('remembers printed hint texts across successful ready passes', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  const label = 'p "Long text" → "Long…" bei 390px';
  const hint =
    `Richtung a: mit … gekürzt: ${label} - gib dem Label Platz (Umbruch oder breiteres Feld). ` +
    'Bleibt es offen, notiere es vor dem Merge.';
  writeDirection('a', '@Component({ template: `<p>Long text</p>` })');
  const withHint = { ...options, layoutOf: () => [{ kind: 'ellipsis' as const, label }] };

  assert.deepEqual(markReady(withHint), { ok: true, hints: [hint] });
  assert.deepEqual(readJson<{ readyHints: string[] }>(file).readyHints, [hint]);
  assert.deepEqual(markReady(options), { ok: true, hints: [] });
  assert.deepEqual(markReady(withHint), { ok: true, hints: [hint], knownHints: [hint] });
  assert.deepEqual(readJson<{ readyHints: string[] }>(file).readyHints, [hint]);
});

test('keeps the hints of a ready pass at their direction and drops them once a pass has none', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ template: `<p>{{ title }} {{ title }}</p>` })');

  assert.equal(markReady(options).ok, true);
  const [hint] = readJson<{ variantInfo: { a: { readyHints: string[] } } }>(file).variantInfo.a.readyHints;
  assert.match(hint ?? '', /^\{\{ title \}\} is shown 2 times inside <p>/u);

  writeDirection('a', '@Component({ template: `<p>{{ title }}</p>` })');
  assert.equal(markReady(options).ok, true);
  assert.equal(
    readJson<{ variantInfo?: { a?: { readyHints?: string[] } } }>(file).variantInfo?.a?.readyHints,
    undefined,
  );
});

test('the Radwerk 12 booking summary keeps its refused etAutoSurface problem for Studio until a pass', (context) => {
  const { options: bare, file, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  const surface = ['background', 'text', 'text-muted', 'border'].map((role) => `--et-surface-${role}`);
  const options = { ...bare, themeVars: { defined: new Set(surface), channels: new Set<string>() } };
  const problem =
    '<aside.grid.gap-[16px]> hat etAutoSurface, malt aber den Hintergrund der Eltern-Fläche (rgb(241 240 232)) ' +
    'statt der eigenen Ebene (rgb(255 255 255)): --et-surface-* am erhöhten Element lesen, nicht über einen :host-Alias';
  writeSketch({
    target: 'components/booking-summary',
    status: 'in progress',
    variantInfo: { a: { round: 'r1', description: 'Unverändert', cost: 'keiner' } },
  });
  writeDirection(
    'a',
    readFileSync(new URL('./__fixtures__/radwerk-12/booking-summary.ts.txt', import.meta.url), 'utf8'),
  );
  const drawnOf = (drawn: string[]) => ({
    ...options,
    drawnProblemsOf: (direction: string) => (direction === 'a' ? drawn : []),
  });
  const stored = () => readJson<SketchJson>(file).variantInfo?.['a'];

  const refused = markReady(drawnOf([problem]));
  assert.equal(refused.ok, false);
  assert.ok(!refused.ok && refused.reason.split('\n').includes(`Richtung a: ${problem}`), JSON.stringify(refused));
  assert.deepEqual(stored()?.drawnProblems, [problem]);
  assert.equal(stored()?.drawnProblemsHash, partHashOf(join(file, '..', 'a')));
  assert.equal(readJson<SketchJson>(file).status, 'in progress');

  const passed = markReady(drawnOf([]));
  assert.equal(passed.ok, true, JSON.stringify(passed));
  assert.equal(stored()?.drawnProblems, undefined);
  assert.equal(stored()?.description, 'Unverändert');
});

test('Studio stops showing the drawn problems of a direction once its files changed', (context) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-v2-drawn-problems-'));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  const sketchDir = sketchDirOf(designRoot, 'tomflix', 'suchleiste');
  const direction = join(sketchDir, 'a');
  const problem = '<aside> hat etAutoSurface, malt aber den Hintergrund der Eltern-Fläche';
  const shown = () => readDesign(project).sketches[0]?.directions[0]?.drawnProblems;

  mkdirSync(direction, { recursive: true });
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { tomflix: {} } }));
  writeFileSync(join(direction, 'direction.component.ts'), '@Component({ template: `<aside></aside>` })');
  writeFileSync(
    join(sketchDir, 'sketch.json'),
    JSON.stringify({
      status: 'in progress',
      variantInfo: { a: { round: 'r1', drawnProblems: [problem], drawnProblemsHash: partHashOf(direction) } },
    }),
  );
  assert.deepEqual(shown(), [problem]);

  writeFileSync(join(direction, 'direction.component.ts'), '@Component({ template: `<aside etAutoSurface></aside>` })');
  assert.deepEqual(shown(), []);
});

test('refuses a red direction', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.icon { fill: var(--x); }` })');

  assert.deepEqual(
    markReady({ ...options, compileErrorOf: (direction) => (direction === 'a' ? 'Unexpected token' : null) }),
    {
      ok: false,
      reason:
        'Richtung a lässt sich nicht übersetzen: tomflix/sketches/suchleiste/a/direction.component.ts: Unexpected token',
    },
  );
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('names the compiler line of a red direction with a statement between @Component and the class', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection(
    'a',
    [
      "import { Component } from '@angular/core';",
      '',
      "@Component({ selector: 'tf-legal-text', template: '<p>Impressum</p>' })",
      "export const switches = { region: ['de', 'at'] };",
      'export class DirectionComponent {}',
      '',
    ].join('\n'),
  );

  const result = markReady({
    ...options,
    compileErrorOf: (direction) => (direction === 'a' ? 'Decorators are not valid here.' : null),
    typeErrorsOf,
  });

  assert.equal(result.ok, false);
  assert.match(result.ok ? '' : result.reason, /^Richtung a lässt sich nicht übersetzen: tomflix\/.*in Zeile 3: /);
  assert.match(result.ok ? '' : result.reason, /Decorators are not valid here/);
  assert.match(result.ok ? '' : result.reason, /setz export const switches über @Component/);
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
      compileErrorOf: (direction) => {
        checked.push(direction);
        return direction === 'a' ? 'Unexpected token' : null;
      },
    }),
    { ok: true, hints: [] },
  );
  assert.deepEqual(checked, ['b']);
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('refuses a direction with a type error and names its line', (context) => {
  const { directory, file, options, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `.a { color: var(--x); }` })');
  writeDirection('b', '@Component({ styles: `.b { color: var(--x); }` })');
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

// B1487: a page that uses an open change of a merged part type-checks against that change and is ready unmerged.
test('checks a page against the open change of a part it imports and names the change in a hint', (context) => {
  const designRoot = join(mkdtempSync(join(tmpdir(), 'studio-v2-ready-change-')), '.ethlete', 'design');
  context.after(() => rmSync(join(designRoot, '..', '..'), { recursive: true, force: true }));
  const product = 'tomflix';
  const write = (path: string, text: string) => writeFileMaking(join(designRoot, product, path), text);
  const header = (extra: string) =>
    "import { Component } from '@angular/core';\n" +
    extra +
    "@Component({ selector: 'tf-site-header', template: '<header></header>' })\n" +
    'export default class DirectionComponent {}\n';
  write('components/site-header/direction.component.ts', header(''));
  write('merged.json', JSON.stringify({ 'components/site-header': { variant: 'a' } }));
  write(
    'sketches/components-site-header/sketch.json',
    JSON.stringify({ status: 'ready', target: 'components/site-header' }),
  );
  write('sketches/components-site-header/a/direction.component.ts', header("export const headerTones = ['hell'];\n"));
  write('sketches/pages-home/sketch.json', JSON.stringify({ status: 'in progress', target: 'pages/home' }));
  write(
    'sketches/pages-home/a/direction.component.ts',
    withPageProposals(
      "import { Component } from '@angular/core';\n" +
        "import SiteHeader, { headerTones } from '@design/components/site-header';\n" +
        'export const switches = { tone: headerTones };\n' +
        "@Component({ selector: 'tf-home', imports: [SiteHeader], template: '<tf-site-header />' })\n" +
        'export default class DirectionComponent {}\n' +
        '/** Beschreibung: Startseite. Kosten: klein. */\n',
      designRoot,
      product,
    ),
  );

  const result = markReady({
    designRoot,
    product,
    sketch: 'pages-home',
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf,
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: noThemeVars,
    write: writeFileSync,
  });

  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  assert.ok(
    result.ok &&
      result.hints.some((hint) =>
        hint.startsWith(
          'Richtung a nutzt die offene Änderung von components/site-header (Skizze components-site-header)',
        ),
      ),
  );
});

test('accepts --et-spacing and --et-radius-* that a merged foundations part declares on its :host', (context) => {
  const { options, designRoot, product, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  const spacing = join(designRoot, product, 'foundations', 'spacing');
  mkdirSync(spacing, { recursive: true });
  writeFileSync(
    join(spacing, 'direction.component.ts'),
    '@Component({ styles: `:host { --et-spacing: 0.6rem; --et-radius-sm: 1rem; }` })',
  );
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'foundations/colors': { variant: 'a' }, 'foundations/spacing': { variant: 'a' } }),
  );
  writeDirection(
    'a',
    '@Component({ styles: `:host .cta { gap: calc(var(--et-spacing) * 2); border-radius: var(--et-radius-sm); }` })',
  );

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

test('accepts the SDK scale names while no merged part declares a scale, also without a theme', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection(
    'a',
    '@Component({ styles: `:host .cta { padding: var(--et-spacing); border-radius: var(--et-radius-full); }` })',
  );

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

test('refuses an --et-* var while the product has no merged theme, naming the var and the file', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', '@Component({ styles: `:host .chip { background: var(--et-surface-background-solid); }` })');

  assert.deepEqual(markReady(options), {
    ok: false,
    reason:
      'Richtung a: --et-surface-background-solid in tomflix/sketches/suchleiste/a/direction.component.ts ist im ' +
      'Theme des Produkts nicht definiert - kein gemergter Teil exportiert Themes (colorThemes: ColorTheme[] und ' +
      'surfaceThemes: SurfaceTheme[] aus @ethlete/core, oder export const themes).',
  });
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('a product without the SDK base checks --<product>-* vars against its colours foundation', (context) => {
  const { options, designRoot, product, writeDirection } = sketchFixture(context);
  rmSync(join(designRoot, 'config.json'));
  const part = join(designRoot, product, 'foundations', 'colors');
  mkdirSync(part, { recursive: true });
  writeFileSync(
    join(part, 'direction.component.ts'),
    '@Component({ styles: `:host { --tomflix-ink: #123456; }` })\nexport class Colors {}',
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/colors': { variant: 'a' } }));
  writeDirection(
    'a',
    '@Component({ styles: `:host .chip { color: var(--tomflix-ink); background: var(--tomflix-gone); }` })',
  );

  assert.deepEqual(markReady(options), {
    ok: false,
    reason:
      'Richtung a: --tomflix-gone in tomflix/sketches/suchleiste/a/direction.component.ts ist im Theme des ' +
      'Produkts nicht definiert - deklariere es in der Farb-Foundation des Produkts.',
  });
});

test('checks --et-* vars against the theme CSS of the SDK the cells render with', async (context) => {
  const { options, file, writeDirection, mergeThemePart } = sketchFixture(context);
  const themeVars = await themeVarsOf(themeCssModuleOf(join(tmpdir(), 'no-project-sdk'), workspaceRoot));
  mergeThemePart();
  writeDirection(
    'a',
    '@Component({ template: `<i style="--et-own: 1px; width: var(--et-own)"></i>`, styles: `' +
      ':host .chip { background: var(--et-tone-fill); color: var(--et-surface-text); }`, })',
  );
  writeDirection('b', '@Component({ styles: `:host .chip { background: var(--et-theme-color-primary-solid); }` })');

  assert.deepEqual(markReady({ ...options, themeVars }), {
    ok: false,
    reason:
      'Richtung b: --et-theme-color-primary-solid in tomflix/sketches/suchleiste/b/direction.component.ts ist im ' +
      'Theme des Produkts nicht definiert.',
  });

  writeDirection('b', '@Component({ styles: `:host .chip { background: var(--et-tone-fill); }` })');

  assert.deepEqual(markReady({ ...options, themeVars }), { ok: true, hints: [] });
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('hints a theme channel var read outside rgb()', (context) => {
  const { options, writeDirection, mergeThemePart } = sketchFixture(context);
  const themeVars = themeVarsFromCss(
    ':root { --et-surface-background: 0 0 0; --et-surface-background-rgb: var(--et-surface-background); ' +
      '--et-surface-background-solid: rgb(var(--et-surface-background-rgb)); }',
  );
  mergeThemePart();
  writeDirection(
    'a',
    '@Component({ styles: `:host .a { color: rgb(var(--et-surface-background-rgb) / 0.5); ' +
      'background: var(--et-surface-background-solid); border-color: var(--et-surface-background); }` })',
  );

  assert.deepEqual(markReady({ ...options, themeVars }), {
    ok: true,
    hints: [
      'Richtung a: --et-surface-background in tomflix/sketches/suchleiste/a/direction.component.ts sind ' +
        'Farbkanäle - nur in rgb(var(...)).',
    ],
  });
});

test('hints a direction that copies a merged part instead of importing it', (context) => {
  const { options, file, writeDirection, writeSketch } = sketchFixture(context);
  const mark = 'M0 0h46l18 18v6H44v76H20V24H0z';
  const logo = join(options.designRoot, options.product, 'foundations', 'logo');
  mkdirSync(logo, { recursive: true });
  writeFileSync(
    join(logo, 'direction.component.ts'),
    `@Component({ selector: 'et-logo-d', template: \`<svg aria-label="Tomflix"><path d="${mark}" /></svg>\` })\n` +
      'export default class DirectionComponent {}',
  );
  writeFileSync(join(options.designRoot, options.product, 'merged.json'), JSON.stringify({ 'foundations/logo': {} }));
  writeSketch({ status: 'in progress', target: 'elements/header' });
  writeDirection(
    'a',
    `@Component({ template: \`<header><svg aria-hidden="true"><path d="${mark}" /></svg></header>\` })`,
  );
  writeDirection(
    'b',
    `import FoundationsLogoPart from '@design/foundations/logo';\n@Component({ template: \`<et-logo-d /><path d="${mark}" />\` })`,
  );

  assert.deepEqual(markReady(options), {
    ok: true,
    hints: [
      'Richtung a: kopiert das Markup des gemergten Teils foundations/logo - importiere ihn statt der Kopie: ' +
        "import FoundationsLogoPart from '@design/foundations/logo'; imports: [FoundationsLogoPart]; <et-logo-d />",
    ],
  });
  assert.equal(readJson<SketchJson>(file).status, 'ready');

  writeSketch({ status: 'in progress', target: 'foundations/logo' });
  const noOwnColours =
    'das Logo schlägt keine eigenen Farben vor - deklariere --logo-background, --logo-text und --logo-accent auf :host und zeichne damit.';

  assert.deepEqual(markReady(options), {
    ok: true,
    hints: [
      ...['a', 'b'].map((key) => `Richtung ${key}: ${noOwnColours}`),
      ...['a', 'b'].flatMap((key) => [
        `Richtung ${key}: Das Logo exportiert kein benanntes Stück (z. B. export class LogoMark); ` +
          'Teile nutzen es über @design/foundations/logo.',
        `Richtung ${key}: Das Logo hat keine Größe zum Setzen - Teile müssten es mit zoom verkleinern. ` +
          'Gib dem Stück ein size-Input oder lass :host die Höhe vom Container übernehmen (height: 100%), ' +
          'damit ein Kopfbereich es ohne zoom setzt.',
      ]),
    ],
  });
});

test('hints a direction that copies a named piece of a merged part until it imports that piece', (context) => {
  const { options, writeDirection, writeSketch } = sketchFixture(context);
  const mark = 'M0 0h46l18 18v6H44v76H20V24H0z';
  const board = 'M0 0h334v100H0zM10 10h20v20H10z';
  const logo = join(options.designRoot, options.product, 'foundations', 'logo');
  mkdirSync(logo, { recursive: true });
  writeFileSync(
    join(logo, 'direction.component.ts'),
    `@Component({ selector: 'et-logo-mark', template: \`<svg><path d="${mark}" /></svg>\` })\n` +
      'export class LogoMark {}\n' +
      `@Component({ selector: 'et-logo-d', imports: [LogoMark], template: \`<et-logo-mark /><path d="${board}" />\` })\n` +
      'export default class DirectionComponent {}',
  );
  writeFileSync(join(options.designRoot, options.product, 'merged.json'), JSON.stringify({ 'foundations/logo': {} }));
  writeSketch({ status: 'in progress', target: 'elements/header' });
  writeDirection('a', `@Component({ template: \`<header><svg><path d="${mark}" /></svg></header>\` })`);
  writeDirection(
    'b',
    `import FoundationsLogoPart from '@design/foundations/logo';\n@Component({ template: \`<path d="${mark}" />\` })`,
  );

  const markLine = "import { LogoMark } from '@design/foundations/logo'; imports: [LogoMark]; <et-logo-mark />";

  assert.deepEqual(markReady(options), {
    ok: true,
    hints: ['a', 'b'].map(
      (key) =>
        `Richtung ${key}: kopiert das Markup von LogoMark aus dem gemergten Teil foundations/logo - ` +
        `importiere es statt der Kopie: ${markLine}`,
    ),
  });
  writeSketch({ status: 'in progress', target: 'elements/header' });

  writeDirection(
    'a',
    `import { LogoMark } from '@design/foundations/logo';\n@Component({ template: \`<et-logo-mark />\` })`,
  );
  writeDirection(
    'b',
    `import FoundationsLogoPart, { LogoMark as Mark } from '@design/foundations/logo';\n` +
      `@Component({ template: \`<path d="${mark}" /><path d="${board}" />\` })`,
  );

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

const contactIcons = {
  phone: '<svg><path d="M13.8 16.5a1 1 0 0 0 1.2-.3l.4-.5A2 2 0 0 1 17 15h3" /></svg>',
  whatsapp: '<svg><path d="M3 16.3a2 2 0 0 1 .1 1.2L2 21l3.4-1.1a2 2 0 0 1 1.1.1" /></svg>',
  clock: '<svg><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2 M12 2a10 10 0 1 0 0 20" /></svg>',
};

const contactIconComponents = {
  phone: '<site-icon name="phone" />',
  whatsapp: '<site-icon name="whatsapp" />',
  clock: '<i [etIcon]="clockIcon"></i>',
};

const headerMarkup = ({ phone, whatsapp, clock }: typeof contactIcons) => `
  <div class="strip">
    <span class="hours">${clock} Mo–Fr 10–17 Uhr</span>
    <span class="quick"><a href="tel:123">${phone} Anrufen</a><a href="/chat">${whatsapp} WhatsApp</a></span>
  </div>
  <div class="bar">
    <a class="brand" href="/">Product A</a>
    <nav aria-label="Hauptnavigation"><a href="/">Start</a><a href="/kontakt">Kontakt</a></nav>
  </div>
`;

const siteHeaderFixture = (context: TestContext) => {
  const fixture = sketchFixture(context);
  const { designRoot, product, writeSketch } = fixture;
  const header = join(designRoot, product, 'components', 'site-header');
  mkdirSync(header, { recursive: true });
  writeFileSync(
    join(header, 'direction.component.ts'),
    `@Component({ selector: 'et-site-header', template: \`${headerMarkup(contactIcons)}\` })\nexport class SiteHeader {}`,
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'components/site-header': {} }));
  writeSketch({ status: 'in progress', target: 'components/visit-info' });

  return fixture;
};

test('allows visit info to share phone, WhatsApp and clock icons with the merged header', (context) => {
  const { options, writeDirection } = siteHeaderFixture(context);
  writeDirection(
    'a',
    `@Component({ template: \`
      <section class="visit">
        <h2>Besuch planen</h2>
        <h3>${contactIcons.clock} Öffnungszeiten</h3>
        <dl><dt>Mo–Fr</dt><dd>10–17 Uhr</dd></dl>
        <address>${contactIcons.phone} 123 ${contactIcons.whatsapp} Nachricht schreiben</address>
      </section>
    \` })`,
  );

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

test('allows the same group of icon components in a different part', (context) => {
  const { options, designRoot, product, writeDirection } = siteHeaderFixture(context);
  const icons = `<div class="icons">${Object.values(contactIconComponents).join('')}</div>`;
  writeFileSync(
    join(designRoot, product, 'components', 'site-header', 'direction.component.ts'),
    `@Component({ selector: 'et-site-header', template: \`${icons}\` })\nexport class SiteHeader {}`,
  );
  writeDirection('a', `@Component({ template: \`<section><h2>Besuch planen</h2>${icons}</section>\` })`);

  assert.deepEqual(markReady(options), { ok: true, hints: [] });
});

test('hints copies of the merged header with its original SVGs or with icon components', (context) => {
  const { options, writeDirection } = siteHeaderFixture(context);
  writeDirection('a', `@Component({ template: \`${headerMarkup(contactIcons)}\` })`);
  writeDirection('b', `@Component({ template: \`<header>${headerMarkup(contactIconComponents)}</header>\` })`);

  const message =
    'kopiert das Markup von SiteHeader aus dem gemergten Teil components/site-header - importiere es statt der Kopie: ' +
    "import { SiteHeader } from '@design/components/site-header'; imports: [SiteHeader]; <et-site-header />";
  const result = markReady(options);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  assert.deepEqual(
    ('hints' in result ? result.hints : []).filter((hint) => hint.includes('kopiert das Markup')),
    [`Richtung a: ${message}`, `Richtung b: ${message}`],
  );
});

const mergeMarkupParts = (
  fixture: ReturnType<typeof sketchFixture>,
  parts: Record<string, { template: string; parent?: string }>,
) => {
  const { designRoot, product } = fixture;
  for (const [part, { template }] of Object.entries(parts)) {
    const directory = join(designRoot, product, part);
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'direction.component.ts'),
      `@Component({ template: \`${template}\` }) export default class DirectionComponent {}`,
    );
  }
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries(Object.entries(parts).map(([part, { parent }]) => [part, { parent }]))),
  );
};

test('allows a worked parent to retain markup it shares with a child extracted from it', (context) => {
  const fixture = sketchFixture(context);
  const parent = 'components/filmdetail-kopf';
  const title = '<p class="parent-look-marker">Eltern tomflix</p>';
  mergeMarkupParts(fixture, { 'elements/watchlist-button': { template: title, parent } });
  fixture.writeSketch({ status: 'in progress', target: parent, mode: 'work-out' });
  fixture.writeDirection('a', `@Component({ template: \`${title}<et-tomflix-switch />\` })`);

  assert.deepEqual(markReady(fixture.options), { ok: true, hints: [] });
});

test('allows a hero banner change to retain its own markup when a merged card has the same template', (context) => {
  const fixture = sketchFixture(context);
  const part = 'components/hero-banner';
  const template = '@if (loading()) {<p>lädt</p>} @else {<p>Titel</p>}';
  mergeMarkupParts(fixture, { [part]: { template }, 'components/film-card': { template } });
  fixture.writeSketch({ status: 'in progress', target: part, change: { part, notes: [] }, mode: 'three-directions' });
  fixture.writeDirection('a', `@Component({ template: \`${template}\` })`);

  assert.deepEqual(markReady(fixture.options), { ok: true, hints: [] });
});

test('allows a work-out of a merged card to keep its markup when a merged banner has the same template', (context) => {
  const fixture = sketchFixture(context);
  const part = 'components/film-card';
  const template = '@if (loading()) {<p>lädt</p>} @else {<p>Titel</p>}';
  mergeMarkupParts(fixture, { [part]: { template }, 'components/hero-banner': { template } });
  fixture.writeSketch({ status: 'in progress', target: part, mode: 'work-out' });
  fixture.writeDirection(
    'a',
    `@Component({ template: \`@if (loading()) {<p>lädt</p>} @else {<p>Titel</p><et-x />}\` })`,
  );

  assert.deepEqual(markReady(fixture.options), { ok: true, hints: [] });
});

test('allows a work-out that drops an extra of its merged card when a merged banner has the plain template', (context) => {
  const fixture = sketchFixture(context);
  const part = 'components/film-card';
  const template = '@if (loading()) {<p>lädt</p>} @else {<p>Titel</p>}';
  const withExtra = '@if (loading()) {<p>lädt</p>} @else {<p>Titel</p><i class="b-look"></i>}';
  mergeMarkupParts(fixture, { [part]: { template: withExtra }, 'components/hero-banner': { template } });
  fixture.writeSketch({ status: 'in progress', target: part, mode: 'work-out' });
  fixture.writeDirection('a', `@Component({ template: \`${template}\` })`);

  assert.deepEqual(markReady(fixture.options), { ok: true, hints: [] });
});

test('allows a filter bar to start from its merged page and then keep just its section', (context) => {
  const fixture = sketchFixture(context);
  const part = 'pages/catalog';
  const section = '<section class="catalog-filter-bar"><h2>Filter</h2></section>';
  const template = `<main><h1>Katalog</h1>${section}</main>`;
  mergeMarkupParts(fixture, { [part]: { template } });
  fixture.writeSketch({
    status: 'in progress',
    target: 'components/filter-bar',
    parent: { sketch: 'pages-catalog', direction: 'a' },
    mode: 'work-out',
  });
  fixture.writeDirection('a', `@Component({ template: \`${template}\` })`);
  fixture.writeDirection('b', `@Component({ template: \`${section}\` })`);

  assert.deepEqual(markReady(fixture.options), { ok: true, hints: [] });
});

test('refuses a change sketch with notes before Tom chose the mode', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  writeSketch({
    status: 'in progress',
    target: 'components/rating-badge',
    change: { part: 'components/rating-badge', notes: ['n1'] },
  });
  writeDirection('a', '@Component({ template: `<p></p>` })');

  const refused = markReady(options);

  assert.equal(refused.ok, false);
  assert.match(refused.ok ? '' : refused.reason, /wait/u);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');

  writeSketch({ ...readJson<SketchJson>(file), mode: 'work-out' });

  assert.equal(markReady(options).ok, true);
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

const mergePart = (designRoot: string, source: string) => {
  const part = join(designRoot, 'tomflix', 'components', 'rating-badge');
  mkdirSync(part, { recursive: true });
  writeFileSync(join(part, 'direction.component.ts'), source);
  writeFileSync(join(designRoot, 'tomflix', 'merged.json'), JSON.stringify({ 'components/rating-badge': {} }));
};

const changeOfPart = { part: 'components/rating-badge', notes: ['n1'] };

test('a change of a part with only its base case is ready without a chosen mode', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  mergePart(options.designRoot, '@Component({ template: `<p></p>` }) export class A {}');
  writeSketch({ status: 'in progress', target: 'components/rating-badge', change: changeOfPart });
  writeDirection('a', '@Component({ template: `<p></p>` })');

  assert.equal(markReady(options).ok, true);
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('a change of a part with switches still waits for Tom to choose the mode', (context) => {
  const { options, writeSketch, writeDirection } = sketchFixture(context);
  mergePart(options.designRoot, 'export const switches = { size: ["sm", "lg"] };');
  writeSketch({ status: 'in progress', target: 'components/rating-badge', change: changeOfPart });
  writeDirection('a', '@Component({ template: `<p></p>` })');

  assert.equal(markReady(options).ok, false);
});

test('settleBaseCaseChange records work-out only for a base-case-only part that waits for nothing', (context) => {
  const { options, file, writeSketch } = sketchFixture(context);
  const settle = () =>
    settleBaseCaseChange({
      designRoot: options.designRoot,
      product: options.product,
      sketch: options.sketch,
      write: writeFileSync,
    });
  mergePart(options.designRoot, 'export const switches = { size: ["sm"] };');
  writeSketch({ status: 'in progress', change: changeOfPart });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, undefined);

  mergePart(options.designRoot, '@Component({ template: `<p></p>` }) export class A {}');
  writeSketch({
    status: 'in progress',
    change: changeOfPart,
    waitsFor: { product: 'sdk', sketch: 'components-button' },
  });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, undefined);

  writeSketch({ status: 'in progress', change: changeOfPart });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, 'work-out');
});

test('settleBaseCaseChange leaves a ready or picked change and a part with listed cases as they are', (context) => {
  const { options, file, writeSketch } = sketchFixture(context);
  const settle = () => settleBaseCaseChange({ ...options, write: writeFileSync });
  mergePart(options.designRoot, '@Component({ template: `<p></p>` }) export class A {}');

  writeSketch({ status: 'ready', change: changeOfPart });
  settle();
  assert.deepEqual([readJson<SketchJson>(file).status, readJson<SketchJson>(file).mode], ['ready', undefined]);

  writeSketch({ status: 'in progress', change: changeOfPart, direction: { variant: 'a', decidedAt: 'now' } });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, undefined);

  writeFileSync(
    join(options.designRoot, 'tomflix', 'components', 'rating-badge', 'cases.json'),
    JSON.stringify([{ id: 'start-phone' }, { id: 'empty-phone' }]),
  );
  writeSketch({ status: 'in progress', change: changeOfPart });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, undefined);
});

test('one merged user keeps a base-case change awaiting a mode', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  const settle = () => settleBaseCaseChange({ ...options, write: writeFileSync });
  const writeUser = (source: string) => {
    const user = join(options.designRoot, 'tomflix', 'components', 'film-card');
    mkdirSync(user, { recursive: true });
    writeFileSync(join(user, 'direction.component.ts'), source);
    writeFileSync(
      join(options.designRoot, 'tomflix', 'merged.json'),
      JSON.stringify({ 'components/rating-badge': {}, 'components/film-card': {} }),
    );
  };
  mergePart(options.designRoot, '@Component({ template: `<p></p>` }) export class A {}');
  writeDirection('a', '@Component({ template: `<p></p>` })');

  writeUser("import { RatingBadge } from '@design/components/rating-badge';");
  writeSketch({ status: 'in progress', target: 'components/rating-badge', change: changeOfPart });
  settle();
  assert.equal(readJson<SketchJson>(file).mode, undefined);
  const refused = markReady(options);
  assert.equal(refused.ok, false);
  assert.match(refused.ok ? '' : refused.reason, /Erst 3 Richtungen/u);

  writeUser("import type { RatingBadge } from '@design/components/rating-badge';");
  settle();
  assert.equal(readJson<SketchJson>(file).mode, 'work-out');
});

test('three directions of a change copy the folder of a and rename only its board', (context) => {
  const { options, directory, writeSketch, writeDirection } = sketchFixture(context);
  writeSketch({ status: 'in progress', target: 'components/rating-badge', change: changeOfPart });
  writeDirection(
    'a',
    [
      "@Component({ selector: 'rating-badge-icon', template: '' }) export class RatingIcon {}",
      "@Component({ selector: 'et-variant-tomflix-suchleiste-a', templateUrl: './board.html' })",
      'export default class Board {}',
    ].join('\n'),
  );
  writeFileSync(join(directory, 'a', 'board.html'), '<rating-badge-icon />');

  assert.deepEqual(chooseSubSketchMode({ ...options, mode: 'three-directions', write: writeFileMaking }), { ok: true });

  for (const key of ['b', 'c']) {
    const source = readFileSync(join(directory, key, 'direction.component.ts'), 'utf8');
    assert.match(source, /selector: 'rating-badge-icon'/u);
    assert.match(source, new RegExp(`selector: 'et-variant-tomflix-suchleiste-${key}'`, 'u'));
    assert.equal(readFileSync(join(directory, key, 'board.html'), 'utf8'), '<rating-badge-icon />');
  }
});

test('a change sketch without notes needs no mode to be ready', (context) => {
  const { options, writeSketch, writeDirection } = sketchFixture(context);
  writeSketch({ status: 'in progress', change: { part: 'components/rating-badge', notes: [] } });
  writeDirection('a', '@Component({ template: `<p></p>` })');

  assert.equal(markReady(options).ok, true);
});

test('a direction judges only the token lines it changed against the merged part', (context) => {
  const { options, file, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  const themeVars = themeVarsFromCss(':root { --et-surface-text: 0 0 0; }');
  const badge = (key: string, extra = '') =>
    "@Component({ selector: 'et-tomflix-rating-badge', styles: `\n" +
    '    :host {\n      font-family: var(--et-font-family);\n' +
    extra +
    `    }\n  \`, }) export class RatingBadge {}\n@Component({ selector: 'et-variant-${key}' }) export default class Board {}`;
  mergeThemePart();
  const merged = join(options.designRoot, 'tomflix', 'components', 'rating-badge');
  mkdirSync(merged, { recursive: true });
  writeFileSync(join(merged, 'direction.component.ts'), badge('a'));
  writeFileSync(
    join(options.designRoot, 'tomflix', 'merged.json'),
    JSON.stringify({ 'foundations/colors': { variant: 'a' }, 'components/rating-badge': { variant: 'a' } }),
  );
  writeSketch({ status: 'in progress', target: 'components/rating-badge' });
  writeDirection('b', badge('b', '      gap: 0.4rem;\n'));

  assert.deepEqual(markReady({ ...options, themeVars }), { ok: true, hints: [] });

  writeSketch({ status: 'in progress', target: 'components/rating-badge' });
  writeDirection('b', badge('b', '      letter-spacing: var(--et-font-family-tracking);\n'));

  assert.deepEqual(markReady({ ...options, themeVars }), {
    ok: false,
    reason:
      'Richtung b: --et-font-family-tracking in tomflix/sketches/suchleiste/b/direction.component.ts ist im ' +
      'Theme des Produkts nicht definiert.',
  });

  writeDirection('b', badge('b', '      & .label { font-size: var(--et-font-size-label); }\n'));

  assert.equal(markReady({ ...options, themeVars }).ok, false);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test("a sub-sketch copy judges only the token lines it changed against its parent's direction", (context) => {
  const { options, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  const themeVars = themeVarsFromCss(
    ':root { --et-surface-color-solid: red; --et-surface-text: red; --et-surface-next-background: red; ' +
      '--et-surface-text-muted: red; }',
  );
  const card = (selector: string, extra = '') =>
    `@Component({ selector: '${selector}', styles: \`\n    :host {\n      color: var(--et-surface-text);\n` +
    '      background: var(--et-surface-next-background);\n' +
    extra +
    '    }\n    .meta {\n      color: var(--et-surface-text-muted);\n    }\n  `, }) export class FilmCard {}';
  const subSketch: SketchJson = {
    status: 'in progress',
    target: 'elements/film-card-meta',
    parent: { sketch: 'components-filmkarte', direction: 'a' },
  };
  mergeThemePart();
  const parent = sketchDirOf(options.designRoot, 'tomflix', 'components-filmkarte');
  mkdirSync(join(parent, 'a'), { recursive: true });
  writeFileSync(join(parent, 'sketch.json'), JSON.stringify({ status: 'in progress', target: 'components/film-card' }));
  writeFileSync(join(parent, 'a', 'direction.component.ts'), card('tf-film-card'));
  writeSketch(subSketch);
  writeDirection('a', card('et-variant-tomflix-suchleiste-a', '      gap: 0.8rem;\n'));

  assert.deepEqual(markReady({ ...options, themeVars }), { ok: true, hints: [] });

  writeSketch(subSketch);
  writeDirection('a', card('et-variant-tomflix-suchleiste-a', '      border-color: var(--et-surface-text-subtle);\n'));

  assert.deepEqual(markReady({ ...options, themeVars }), {
    ok: false,
    reason:
      'Richtung a: --et-surface-text-subtle in tomflix/sketches/suchleiste/a/direction.component.ts ist im ' +
      'Theme des Produkts nicht definiert.',
  });
});

test('a sub-sketch whose piece needs an input no switch sets is refused', (context) => {
  const { options, writeSketch, writeDirection } = sketchFixture(context);
  const piece = (inputs: string) =>
    `import { Component, input } from '@angular/core';\n\n@Component({ selector: 'et-tomflix-suchleiste', template: '' })\n` +
    `export class Suchleiste {\n  ${inputs}\n}\n\n` +
    "@Component({ selector: 'et-variant-tomflix-suchleiste-a', template: '<et-tomflix-suchleiste />', imports: [Suchleiste] })\n" +
    'export default class DirectionComponent {}\n';
  const subSketch: SketchJson = {
    status: 'in progress',
    target: 'elements/suchleiste',
    parent: { sketch: 'pages-start', direction: 'a' },
  };
  writeSketch(subSketch);
  writeDirection('a', piece('public readonly query = input.required<string>();'));

  const refused = markReady(options);
  assert.equal(refused.ok, false);
  assert.match('reason' in refused ? refused.reason : '', /Suchleiste braucht query, kein Schalter setzt es/u);

  writeSketch(subSketch);
  writeDirection('a', piece("public readonly query = input('');"));

  assert.equal(markReady(options).ok, true);
});

test('a page asks for its block list and then looks up each listed block, without blocking ready', (context) => {
  const { options, file, designRoot, product, writeSketch, writeDirection } = sketchFixture(context);
  writeDirection('a', withPageProposals('@Component({ template: `<main></main>` })', designRoot, product));

  writeSketch({ status: 'in progress', target: 'pages/start' });
  assert.deepEqual(markReady(options), {
    ok: true,
    hints: [
      'Die Seite hat keine Blockliste: nenne jeden sichtbaren Block mit ready --blocks <layer>/<name>,... ' +
        '(oder none) und schlag jeden mit lookup nach.',
    ],
  });

  writeSketch({ status: 'in progress', target: 'pages/start', blocks: ['components/hero'] });
  assert.deepEqual(markReady(options), {
    ok: true,
    hints: ['Block components/hero: missing: create --parent a sub-sketch for it'],
  });
  assert.equal(readJson<SketchJson>(file).status, 'ready');
});

test('choosing the way of a ready sub-sketch with a keeps it ready', (context) => {
  const { options, file, writeSketch, writeDirection } = sketchFixture(context);
  writeSketch({
    status: 'ready',
    target: 'components/rating-badge',
    parent: { sketch: 'seite', direction: 'a' },
    variantInfo: { a: { round: 'r1' } },
  });
  writeDirection(
    'a',
    "@Component({ selector: 'et-variant-tomflix-suchleiste-a', template: '' }) export default class {}",
  );

  assert.deepEqual(chooseSubSketchMode({ ...options, mode: 'work-out', write: writeFileMaking }), { ok: true });
  assert.equal(readJson<SketchJson>(file).status, 'ready');
  assert.equal(readJson<SketchJson>(file).mode, 'work-out');
});

test('refuses a colours direction whose adjacent surface levels lie under the threshold and names each pair', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection(
    'c',
    readFileSync(join(import.meta.dirname, 'fixtures', 'tomflix-colors-direction-c.fixture.mts'), 'utf8'),
  );

  const result = markReady(options);

  assert.equal(result.ok, false);
  const reason = result.ok ? '' : result.reason;
  const lines = reason.split('\n');
  assert.equal(lines.length, 3);
  assert.match(
    lines[0] ?? '',
    /^Richtung c: dark surface levels dark-sunken \(elevation -1\) and dark \(elevation 0\): background ΔE 3\.12/u,
  );
  assert.match(lines[1] ?? '', /dark \(elevation 0\) and dark-elevated \(elevation 1\): background ΔE 4\.84/u);
  assert.match(
    lines[2] ?? '',
    /dark-elevated \(elevation 1\) and dark-elevated-2 \(elevation 2\): background ΔE 4\.78/u,
  );
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('takes the surface level threshold of the product config', (context) => {
  const { options, designRoot, product, writeDirection } = sketchFixture(context);
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components', surfaceLevelMinDeltaE: 3 } } }),
  );
  writeDirection(
    'c',
    readFileSync(join(import.meta.dirname, 'fixtures', 'tomflix-colors-direction-c.fixture.mts'), 'utf8'),
  );

  assert.equal(markReady(options).ok, true);
});

test('refuses close surface levels in a colours direction that also has a default export', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection(
    'c',
    `${readFileSync(join(import.meta.dirname, 'fixtures', 'tomflix-colors-direction-c.fixture.mts'), 'utf8')}\nexport default ColorsBoard;\n`,
  );

  const result = markReady(options);

  assert.equal(result.ok, false);
  const reason = result.ok ? '' : result.reason;
  assert.equal(reason.split('\n').length, 3);
  assert.match(reason, /^Richtung c: dark surface levels dark-sunken/u);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('refuses a colours direction whose themes cannot be read and names the file and the error', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection('c', 'export const surfaceThemes = [missingTheme];\n');

  const result = markReady(options);

  assert.equal(result.ok, false);
  const reason = result.ok ? '' : result.reason;
  assert.match(reason, /Richtung c: .*direction\.component\.ts.*missingTheme is not defined/u);
});

test('hints a logo direction that exports no named piece, so the hint reaches the agent and not the cell', (context) => {
  const { options, writeDirection, writeSketch } = sketchFixture(context);
  writeSketch({ status: 'in progress', target: 'foundations/logo' });
  writeDirection('a', '@Component({ template: `<svg></svg>` })\nexport default class DirectionComponent {}');
  writeDirection(
    'b',
    "@Component({ selector: 'et-logo-mark', template: `<svg></svg>` })\nexport class LogoMark {}\n" +
      '@Component({ imports: [LogoMark], template: `<et-logo-mark />` })\nexport default class DirectionComponent {}',
  );

  const result = markReady(options);

  assert.deepEqual(
    (result.hints ?? []).filter((hint) => hint.includes('kein benanntes Stück')),
    [
      'Richtung a: Das Logo exportiert kein benanntes Stück (z. B. export class LogoMark); ' +
        'Teile nutzen es über @design/foundations/logo.',
    ],
  );
});

test('hints a logo direction that has no size to set, so a header never needs zoom', (context) => {
  const { options, writeDirection, writeSketch } = sketchFixture(context);
  writeSketch({ status: 'in progress', target: 'foundations/logo' });
  writeDirection(
    'a',
    '@Component({ selector: \'et-logo-mark\', template: `<svg viewBox="0 0 72 72"></svg>`, styles: `:host { display: inline-block; }` })\n' +
      'export class LogoMark {}\nexport default class DirectionComponent {}',
  );
  writeDirection(
    'b',
    "@Component({ selector: 'et-logo-mark', template: `<svg></svg>`, styles: `:host { display: inline-block; height: 100%; }` })\n" +
      'export class LogoMark {}\nexport default class DirectionComponent {}',
  );
  writeDirection(
    'c',
    "@Component({ selector: 'et-logo-mark', template: `<svg></svg>` })\n" +
      'export class LogoMark { readonly size = input(32); }\nexport default class DirectionComponent {}',
  );

  const result = markReady(options);

  assert.deepEqual(
    (result.hints ?? []).filter((hint) => hint.includes('keine Größe zum Setzen')).map((hint) => hint.slice(0, 11)),
    ['Richtung a:'],
  );
});

const colorsDirectionA = readFileSync(
  join(import.meta.dirname, 'fixtures', 'tomflix-colors-direction-a.fixture.mts'),
  'utf8',
);

test('refuses a colours direction whose default accent misses AA on a surface and names the board remedy', (context) => {
  const { options, file, writeDirection } = sketchFixture(context);
  writeDirection('a', colorsDirectionA.replaceAll(/,\s*colorThemeVariants:\s*\{[^}]*\}/gu, ''));

  const result = markReady(options);

  assert.equal(result.ok, false);
  const reason = result.ok ? '' : result.reason;
  assert.match(reason, /^Richtung a: default colour theme brand: tone text under 4\.5:1/u);
  assert.match(reason, /dark-elevated-2 rest 3\.9:1/u);
  assert.match(reason, /light rest 2\.5:1/u);
  assert.match(reason, /fix: colorThemeVariants \{ brand: 'brand-on-light' \} on light/u);
  assert.equal(readJson<SketchJson>(file).status, 'in progress');
});

test('passes a colours direction whose accent reads as text, on its fill and on its own tint', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection(
    'a',
    [
      'export const surfaceThemes = [',
      "  { name: 'night', isDefault: true, background: '20 20 20', color: '255 255 255', colorMuted: '220 220 220', colorSubtle: '190 190 190' },",
      '];',
      'export const colorThemes = [',
      "  { name: 'brand', isDefault: true, primary: { color: { default: '255 255 255' }, onColor: { default: '0 0 0' } } },",
      '];',
      '',
    ].join('\n'),
  );

  assert.equal(markReady(options).ok, true);
});

test('refuses a colours direction whose tones fail on their own tint, the pair an inherited badge draws', (context) => {
  const { options, writeDirection } = sketchFixture(context);
  writeDirection('a', colorsDirectionA);

  const result = markReady(options);

  assert.equal(result.ok, false);
  assert.match(
    result.ok ? '' : result.reason,
    /colour theme \w[\w-]*: text on its tint \(inherited SDK badge, chip\) under 4\.5:1/u,
  );
});

const tomflixSpacingDirection = readFileSync(
  join(import.meta.dirname, 'fixtures', 'tomflix-spacing-direction.fixture.txt'),
  'utf8',
);
const tomflixPosterCardDirection = readFileSync(
  join(import.meta.dirname, 'fixtures', 'tomflix-poster-card-direction.fixture.txt'),
  'utf8',
);

const withPosterSamples = (designRoot: string, product: string) => {
  const sampleDir = join(designRoot, product, 'sample-data');
  mkdirSync(sampleDir, { recursive: true });
  writeFileSync(
    join(sampleDir, 'shapes.ts'),
    'export type Title = { title: string; year: string; poster: string; posterSmall: string; backdrop: string };\n',
  );
  writeFileSync(
    join(sampleDir, 'titles.ts'),
    [
      "import type { Title } from './shapes';",
      "import poster1917 from './media/1917-2019-plakat.webp';",
      "import postersmall1917 from './media/1917-2019-plakat-klein.webp';",
      "import backdrop1917 from './media/1917-2019-hintergrund.webp';",
      '',
      'export default {',
      "  '1917': { title: '1917', year: '2019', poster: poster1917, posterSmall: postersmall1917, backdrop: backdrop1917 },",
      '} satisfies Record<string, Title>;',
      '',
    ].join('\n'),
  );
};

const themedVars = (...sources: string[]) => ({
  defined: new Set(sources.flatMap((source) => source.match(/--et-(?:surface|theme)-[\w-]+/gu) ?? [])),
  channels: new Set<string>(),
});

const assertReady = (result: ReturnType<typeof markReady>) =>
  assert.equal(result.ok, true, result.ok ? '' : result.reason);

test('hints a drawing with empty poster and thumbnail areas while the product has sample images, naming the record to wire', (context) => {
  const { options, designRoot, product, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  withPosterSamples(designRoot, product);
  writeSketch({ status: 'in progress', target: 'foundations/spacing' });
  writeDirection('a', tomflixSpacingDirection);

  const result = markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection) });

  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  const reason = result.ok ? result.hints.join('\n') : '';
  assert.match(reason, /Richtung a: empty image area \.poster \(aspect-ratio 2 \/ 3, <div class="poster">\)/u);
  assert.match(reason, /Richtung a: empty image area \.thumb \(aspect-ratio 16 \/ 9, <div class="thumb">\)/u);
  assert.match(reason, /sample-data\/titles\.ts, 1 Title records with poster, posterSmall, backdrop/u);
  assert.match(
    reason,
    /sample --product tomflix --records titles --shape Title --name 1917 --part foundations\/spacing/u,
  );
});

test('passes a drawing whose poster areas hold images', (context) => {
  const { options, designRoot, product, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  withPosterSamples(designRoot, product);
  writeSketch({ status: 'in progress', target: 'components/poster-card' });
  writeDirection('a', tomflixPosterCardDirection);

  assertReady(markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection, tomflixPosterCardDirection) }));

  writeSketch({ status: 'in progress', target: 'foundations/icons' });
  writeDirection(
    'a',
    tomflixSpacingDirection
      .replace('<span>{{ t.title }}</span>', '<img [src]="t.poster" alt="" />')
      .replace(
        '<div class="thumb" etProvideSurface="dark-elevated-2"></div>',
        '<img class="thumb" [src]="s.thumb" alt="" />',
      ),
  );

  assertReady(markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection, tomflixPosterCardDirection) }));
});

test('passes empty image areas while the product has no sample data with images', (context) => {
  const { options, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  writeSketch({ status: 'in progress', target: 'foundations/icons' });
  writeDirection('a', tomflixSpacingDirection);

  assertReady(markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection, tomflixPosterCardDirection) }));
});

test('hints a title printed twice inside one card, and leaves title art next to a text title alone', (context) => {
  const { options, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  writeSketch({ status: 'in progress', target: 'foundations/icons' });
  writeDirection('a', tomflixSpacingDirection);

  const result = markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection) });

  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  const hints = result.ok ? result.hints : [];
  assert.equal(
    hints.filter((hint) => /\{\{ t\.title \}\} is shown 2 times inside <article class="card">/u.test(hint)).length,
    1,
  );
  assert.equal(hints.filter((hint) => hint.includes('s.title')).length, 0);

  writeDirection(
    'a',
    tomflixSpacingDirection.replace('<span>{{ t.title }}</span>', '<img [src]="t.titleArt" alt="" />'),
  );
  const fixed = markReady({ ...options, themeVars: themedVars(tomflixSpacingDirection) });
  assert.equal((fixed.ok ? fixed.hints : []).filter((hint) => /is shown \d+ times/u.test(hint)).length, 0);
});

const fixedWidthDirection = (extra = '') =>
  [
    '@Component({ selector: \'et-price-list\', template: `<div class="cards"></div>`, styles: `',
    `  :host { display: flex; width: 1120px; ${extra}}`,
    '  :host .cards { display: grid; grid-template-columns: 1fr 1fr; }',
    '` })',
    'export default class DirectionComponent {}',
  ].join('\n');

test('marks a direction with a desktop-fixed width ready and keeps the fixed-width hint', (context) => {
  const { options, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  writeSketch({ status: 'in progress', target: 'components/price-list' });
  writeDirection('a', fixedWidthDirection());

  const result = markReady(options);

  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  assert.ok(
    (result.ok ? result.hints : []).some((hint) => /feste Breite .*1120px/u.test(hint)),
    JSON.stringify(result),
  );
});

test('still refuses a direction with a hard-coded colour next to a fixed width, naming only the colour as the block', (context) => {
  const { options, writeSketch, writeDirection, mergeThemePart } = sketchFixture(context);
  mergeThemePart();
  writeSketch({ status: 'in progress', target: 'components/price-list' });
  writeDirection('a', fixedWidthDirection('color: #ff0000; '));

  const result = markReady(options);

  assert.equal(result.ok, false);
  const reason = result.ok ? '' : result.reason;
  assert.ok(reason.includes('feste Farben'), reason);
  assert.ok(!reason.includes('feste Breite'), reason);
  assert.ok(
    (result.hints ?? []).some((hint) => /feste Breite .*1120px/u.test(hint)),
    JSON.stringify(result),
  );
});

describe('open rounds', () => {
  const fixture = (context: TestContext, json: SketchJson) => {
    const designRoot = mkdtempSync(join(tmpdir(), 'studio-v2-ready-round-'));
    context.after(() => rmSync(designRoot, { recursive: true, force: true }));

    const product = 'tomflix';
    const sketch = 'suchleiste';
    const directory = sketchDirOf(designRoot, product, sketch);
    const file = join(directory, 'sketch.json');

    for (const key of ['a', 'b', 'c']) {
      mkdirSync(join(directory, key), { recursive: true });
      writeFileSync(join(directory, key, 'direction.component.ts'), '@Component({ template: `<p>Suche</p>` })');
    }
    writeFileSync(file, JSON.stringify(json));

    const options = {
      designRoot,
      product,
      sketch,
      compileErrorOf: () => null,
      layoutOf: () => [],
      switchFailuresOf: () => [],
      typeErrorsOf: () => new Map<string, string>(),
      templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
      themeVars: { defined: new Set<string>(), channels: new Set<string>() },
      write: writeFileSync,
    };

    return { file, options, designRoot, product, sketch };
  };

  test('ready refuses while a round is open and names addressed --round', (context) => {
    // Tom 09.12.: ready waits until the agent has acknowledged the open round with addressed --round.
    const { file, options } = fixture(context, {
      status: 'in progress',
      rounds: [{ key: '1' }, { key: '2' }],
      roundRequest: { requestedAt: '2026-12-09T10:00:00.000Z', comments: ['n1'] },
    });

    const result = markReady(options);

    assert.equal(result.ok, false);
    assert.match(!result.ok ? result.reason : '', /addressed --product tomflix --sketch suchleiste --round 2/);
    assert.equal(readJson<SketchJson>(file).status, 'in progress');
  });

  test('a round started while ready checks stays open and the sketch is not marked ready', (context) => {
    const { file, options, designRoot, product, sketch } = fixture(context, {
      status: 'in progress',
      target: 'components/suchleiste',
    });

    const result = markReady({
      ...options,
      typeErrorsOf: () => {
        const started = startRound({ designRoot, product, sketch, note: 'Größere Schrift', write: writeFileMaking });
        assert.deepEqual(started, { ok: true });
        return new Map<string, string>();
      },
    });
    const after = readJson<SketchJson>(file);

    assert.equal(result.ok, false);
    assert.notEqual(after.status, 'ready');
    assert.ok(after.roundRequest);
  });

  test('a pick made while ready checks is not flipped back to ready', (context) => {
    const { file, options } = fixture(context, { status: 'in progress' });
    const decidedAt = '2026-12-09T10:00:00.000Z';

    const result = markReady({
      ...options,
      typeErrorsOf: () => {
        const json = readJson<SketchJson>(file);
        writeFileSync(file, JSON.stringify({ ...json, mode: 'work-out', direction: { variant: 'b', decidedAt } }));
        return new Map<string, string>();
      },
    });
    const after = readJson<SketchJson>(file);

    assert.equal(result.ok, false);
    assert.notEqual(after.status, 'ready');
    assert.equal(after.mode, 'work-out');
  });
});

describe('copies of an open sketch (tomflix-b1283b home b and its open continue-watching)', () => {
  const fixture = (name: string) =>
    readFileSync(
      join(import.meta.dirname, '__fixtures__', 'tomflix-b1283b', `${name}.direction.component.ts.txt`),
      'utf8',
    );

  const openProduct = (context: TestContext) => {
    const { options, designRoot, product, mergeThemePart } = sketchFixture(context);
    mergeThemePart();
    const place = (sketch: string, direction: string, json: SketchJson, source: string) => {
      const directory = sketchDirOf(designRoot, product, sketch);
      mkdirSync(join(directory, direction), { recursive: true });
      writeFileSync(join(directory, direction, 'direction.component.ts'), source);
      writeFileSync(join(directory, 'sketch.json'), JSON.stringify(json));
    };
    place(
      'pages-home',
      'b',
      {
        target: 'pages/home',
        status: 'in progress',
        direction: { variant: 'b', decidedAt: '2026-12-12T00:00:00.000Z' },
        variantInfo: { b: { round: 'r1' } },
      } as SketchJson,
      withPageProposals(fixture('pages-home-b'), designRoot, product),
    );
    place(
      'pages-continue-watching',
      'a',
      {
        target: 'components/continue-watching',
        status: 'in progress',
        parent: { sketch: 'pages-home', direction: 'b' },
        variantInfo: { a: { round: 'r1' } },
      } as SketchJson,
      fixture('pages-continue-watching-a'),
    );

    const used = `${fixture('pages-home-b')}${fixture('pages-continue-watching-a')}`.match(/--et-[\w-]+/gu) ?? [];

    return { ...options, themeVars: { defined: new Set(used), channels: new Set<string>() } };
  };

  test('ready on the page reports the .row-head it styles like the open continue-watching sketch', (context) => {
    const options = openProduct(context);
    const result = markReady({ ...options, sketch: 'pages-home' });

    assert.equal(result.ok, true, result.ok ? '' : result.reason);
    assert.ok(
      result.hints?.some((hint) => /\.row-head\b.*components\/continue-watching/u.test(hint)),
      result.hints?.join('\n'),
    );
  });

  test('a second ready still reports the copy, never as a known hint', (context) => {
    const options = openProduct(context);
    markReady({ ...options, sketch: 'pages-home' });
    const again = markReady({ ...options, sketch: 'pages-home' });

    assert.equal(again.ok, true, again.ok ? '' : again.reason);
    const copies = (again.ok ? again.hints : []).filter((hint) => /continue-watching/u.test(hint));
    assert.ok(copies.length, 'the copy hint is reported again');
    assert.ok(copies.every((hint) => !(again.ok && again.knownHints?.includes(hint))));
  });

  test('ready on the sub-sketch does not count its own parent page as a copy', (context) => {
    const options = openProduct(context);
    const result = markReady({ ...options, sketch: 'pages-continue-watching' });

    assert.ok(!result.hints?.some((hint) => /pages\/home/u.test(hint)), result.hints?.join('\n') ?? '');
  });
});
