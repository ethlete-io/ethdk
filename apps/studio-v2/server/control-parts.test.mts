import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { controlMessagesOf, controlPartLinesOf, controlPartsOf, handBuiltControlsOf } from './control-parts.mts';
import { type DirectionFacts, runReadyChecks } from './ready-checks.mts';

const FIXTURE = readFileSync(
  new URL('./__fixtures__/hand-built-controls/list-filters.direction.component.ts.txt', import.meta.url),
  'utf8',
);

const EXPORTED = [
  'FormFieldComponent',
  'SelectComponent',
  'SelectOptionComponent',
  'InputComponent',
  'SegmentedButtonGroupComponent',
  'SegmentedButtonComponent',
  'ChipComponent',
  'CheckboxComponent',
].map((className) => ({ className }));

const templateOf = (template: string) => `@Component({ template: \`${template}\` })\nclass A {}\n`;

test('the control parts come from what the installed SDK exports, with their import', () => {
  const parts = controlPartsOf(EXPORTED);

  assert.deepEqual(
    parts.map(({ kind }) => kind),
    ['select', 'input', 'choice', 'checkbox'],
  );
  assert.equal(
    parts.find(({ kind }) => kind === 'select')?.importLine,
    "import { FormFieldComponent, SelectComponent, SelectOptionComponent } from '@ethlete/components'",
  );
  assert.deepEqual(controlPartsOf([]), []);
  assert.deepEqual(controlPartLinesOf([]), []);
  assert.match(controlPartLinesOf(parts).join('\n'), /select \/ dropdown menu: <et-select>.*SelectComponent/u);
});

test('a native select, a search input and a pressed-button group are found as hand-built controls', () => {
  assert.deepEqual(
    [...handBuiltControlsOf(FIXTURE)],
    [
      ['select', ['<select>']],
      ['input', ['<input type="search">']],
      ['choice', ['.kind buttons']],
    ],
  );
});

test('a text triangle on a button is a hand-built select', () => {
  assert.deepEqual(
    [...handBuiltControlsOf(templateOf('<button class="sort">Recent ▼</button>'))],
    [['select', ['<button> with a text triangle']]],
  );
});

test('SDK controls and a lone pressed button are not hand-built', () => {
  const source = templateOf(
    '<et-form-field><et-select><et-select-option value="a">A</et-select-option></et-select></et-form-field>' +
      '<input etSelectSearch /><button class="like" aria-pressed="true">Like</button><button type="button">Go</button>',
  );

  assert.deepEqual([...handBuiltControlsOf(source)], []);
});

test('ready hints a native select on a base with a select part, naming the part and its import', () => {
  const direction: DirectionFacts = {
    key: 'a',
    where: 'sketch/a/direction.component.ts',
    source: FIXTURE,
    css: [],
    typeError: undefined,
    templateErrors: [],
    unusedImports: [],
    layout: [],
    switchFailures: [],
    switchKeys: [],
    tokens: { undefinedVars: [], channelVars: [] },
  };
  const parts = controlPartsOf(EXPORTED);
  const findings = runReadyChecks([direction], {
    mergedParts: [],
    productHasSpacing: true,
    productHasTheme: true,
    piece: null,
    subSketch: null,
    controlParts: parts,
  });
  const select = findings.find(({ message }) => message.includes('<select>'));

  assert.equal(select?.severity, 'hint');
  assert.match(select?.message ?? '', /<et-select>.*import \{ FormFieldComponent, SelectComponent/u);
  assert.equal(controlMessagesOf('a', FIXTURE, parts).length, 3);
  assert.deepEqual(controlMessagesOf('a', FIXTURE, []), []);
});
