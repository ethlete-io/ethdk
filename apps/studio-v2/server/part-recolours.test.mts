import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { sketchDirOf } from './sketch-actions.mts';
import { withPageProposals } from './page-foundations.fixture.mts';
import { markReady } from './sketch-ready.mts';

const fixture = (name: string) => readFileSync(join(import.meta.dirname, '__fixtures__', name), 'utf8');

const PAGES_START_A = fixture('tomflix-pages-start-a.direction.component.ts.txt');
const FOUNDATIONS_LOGO = fixture('tomflix-foundations-logo.direction.component.ts.txt');
const FOUNDATIONS_COLORS = fixture('tomflix-foundations-colors.direction.component.ts.txt');
const WAY =
  ' - das Aussehen eines Teils gehört in den Teil, hier nur platzieren und skalieren. Nimm das Umfärben zurück; ' +
  'soll der Teil anders aussehen: Änderungs-Skizze von foundations/logo (edit --product tomflix --part foundations/logo).';

const projectFixture = (context: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-part-recolours-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const designRoot = join(root, '.ethlete', 'design');
  const product = 'tomflix';
  const sketch = 'pages-start';
  const directory = sketchDirOf(designRoot, product, sketch);
  mkdirSync(join(directory, 'a'), { recursive: true });
  mkdirSync(join(designRoot, product, 'foundations', 'logo'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { [product]: {} } }));
  writeFileSync(join(designRoot, product, 'foundations', 'logo', 'direction.component.ts'), FOUNDATIONS_LOGO);
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'foundations/logo': { hash: '2990d3ae700d384d', variant: 'a', round: 'r1' } }),
  );
  writeFileSync(join(directory, 'sketch.json'), JSON.stringify({ status: 'in progress', target: 'pages/start' }));

  return (source: string) => {
    writeFileSync(join(directory, 'a', 'direction.component.ts'), withPageProposals(source, designRoot, product));

    const result = markReady({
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
    });

    return { ok: result.ok, messages: result.ok ? result.hints : result.reason.split('\n') };
  };
};

test('hints the tomflix start page that recolours the merged logo mark through .word .o', (context) => {
  const ready = projectFixture(context);
  const { ok, messages } = ready(PAGES_START_A);

  assert.equal(ok, true);
  assert.ok(
    messages.includes(
      `Richtung a: färbt den gemergten Teil foundations/logo um (.word .o: --o-color, color, --logo-cut)${WAY}`,
    ),
    messages.join('\n'),
  );
});

test('hints a style binding of a colour on the imported logo mark', (context) => {
  const ready = projectFixture(context);
  const { ok, messages } = ready(FOUNDATIONS_COLORS);

  assert.equal(ok, true);
  assert.ok(
    messages.includes(`Richtung a: färbt den gemergten Teil foundations/logo um (<et-logo-mark [style.color]>)${WAY}`),
    messages.join('\n'),
  );
});

test('accepts a page that only places and scales the imported logo mark', (context) => {
  const ready = projectFixture(context);
  const placed = PAGES_START_A.replace(
    '.word .o { --o-color: var(--et-theme-color-primary-solid); color: var(--o-color); --logo-cut: var(--et-surface-background-solid); }',
    '.word .o { }',
  );

  assert.notEqual(placed, PAGES_START_A);
  assert.ok(!ready(placed).messages.some((message) => message.includes('färbt den gemergten Teil')));
});

test('names a rule that reaches into the part with ::ng-deep, not one that styles projected page content', (context) => {
  const ready = projectFixture(context);
  const source = (styles: string) =>
    "import { Component } from '@angular/core';\nimport { LogoMark } from '@design/foundations/logo';\n" +
    '@Component({ selector: "et-x", imports: [LogoMark], template: `<et-logo-mark class="mark" /><span class="mark">t</span>`, ' +
    `styles: \`${styles}\` }) export default class X {}`;

  assert.ok(
    ready(source('.mark ::ng-deep .hole { fill: var(--x); }')).messages.includes(
      `Richtung a: färbt den gemergten Teil foundations/logo um (.mark ::ng-deep .hole: fill)${WAY}`,
    ),
  );
  assert.ok(
    !ready(
      source('.mark circle { fill: var(--x); } span.mark { color: var(--x); } :host .mark { font-size: 2em; }'),
    ).messages.some((message) => message.includes('färbt den gemergten Teil')),
  );
});
