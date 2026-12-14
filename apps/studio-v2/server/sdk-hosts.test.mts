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
const SDK_NEXT79_INPUT = fixture('sdk-next79-input.d.ts.txt');
const UNHOSTED_INPUT =
  'Richtung a: <et-input> steht außerhalb von <et-form-field> - das SDK zeichnet Rahmen und Zustände dieses ' +
  'Felds nur dort. Setze es hinein: <et-form-field><et-input … /></et-form-field>.';

const projectFixture = (context: TestContext, sdkTypes: string) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-sdk-hosts-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const designRoot = join(root, '.ethlete', 'design');
  const sdk = join(root, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdk, 'types'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture' }));
  writeFileSync(
    join(sdk, 'package.json'),
    JSON.stringify({ name: '@ethlete/components', exports: { './package.json': './package.json' } }),
  );
  writeFileSync(join(sdk, 'types', 'ethlete-components.d.ts'), sdkTypes);

  const product = 'tomflix';
  const sketch = 'pages-start';
  const directory = sketchDirOf(designRoot, product, sketch);
  mkdirSync(join(directory, 'a'), { recursive: true });
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  writeFileSync(join(directory, 'sketch.json'), JSON.stringify({ status: 'in progress', target: 'pages/start' }));

  const ready = (source: string) => {
    writeFileSync(join(directory, 'a', 'direction.component.ts'), withPageProposals(source, designRoot, product));

    return markReady({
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
  };

  return { ready };
};

const messagesOf = (result: ReturnType<ReturnType<typeof projectFixture>['ready']>) =>
  result.ok ? result.hints : result.reason.split('\n');

test('hints the tomflix start page whose search et-input sits outside et-form-field', (context) => {
  const { ready } = projectFixture(context, SDK_NEXT79_INPUT);
  const result = ready(PAGES_START_A);

  const hints = result.hints ?? [];

  assert.ok(hints.includes(UNHOSTED_INPUT), hints.join('\n'));
  assert.ok(!messagesOf(result).includes(UNHOSTED_INPUT) || result.ok, 'the hint must not block');
});

test('accepts the same search once et-form-field wraps it', (context) => {
  const { ready } = projectFixture(context, SDK_NEXT79_INPUT);
  const wrapped = PAGES_START_A.replace(
    '<et-input class="search" placeholder="Titel, Regie oder Darsteller suchen" />',
    '<et-form-field class="search"><et-input placeholder="Titel, Regie oder Darsteller suchen" /></et-form-field>',
  );

  assert.notEqual(wrapped, PAGES_START_A);
  assert.ok(!messagesOf(ready(wrapped)).some((message) => message.includes('<et-form-field>')));
});

test('reads the host a newer SDK names in the JSDoc and accepts the directive form of the host', (context) => {
  const { ready } = projectFixture(
    context,
    [
      '/**',
      ' * A dropdown form control to pick one or several options. Use `<et-select>` with `et-select-option` children',
      ' * inside `et-form-field`.',
      ' */',
      'export declare class SelectComponent {',
      '  static ɵcmp: i0.ɵɵComponentDeclaration<SelectComponent, "et-select", never, {}, {}, never, never, true, never>;',
      '}',
      '/**',
      ' * One side of a match. Used inside `et-match-card` and on its own.',
      ' */',
      'export declare class MatchParticipantComponent {',
      '  static ɵcmp: i0.ɵɵComponentDeclaration<MatchParticipantComponent, "et-match-participant", never, {}, {}, never, never, true, never>;',
      '}',
    ].join('\n'),
  );
  const source = (template: string) => `@Component({ template: \`${template}\` }) export default class A {}`;
  const unhosted =
    'Richtung a: <et-select> steht außerhalb von <et-form-field> - das SDK zeichnet Rahmen und Zustände dieses ' +
    'Felds nur dort. Setze es hinein: <et-form-field><et-select … /></et-form-field>.';

  assert.ok(messagesOf(ready(source('<div><et-select /><et-match-participant /></div>'))).includes(unhosted));
  assert.ok(
    !messagesOf(ready(source('<div etFormField>@if (open) {<et-select />}</div>'))).some((message) =>
      message.includes('steht außerhalb'),
    ),
  );
});
