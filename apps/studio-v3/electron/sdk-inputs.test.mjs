import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { changedInputValues, sdkInputsOf, setInputValue } from '../src/app/component-inputs.ts';
import { splitPartsIn } from './bausteine.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { sdkClasses, sdkInputFieldsOf } from './sdk-hosts.mjs';

const fieldOn = (kind, key) => sdkInputFieldsOf(kind).find((field) => field.key === key);

test('the inputs the SDK declares become fields by their type, closed choices first', () => {
  assert.deepEqual(fieldOn('ButtonComponent', 'variant'), {
    key: 'variant',
    kind: 'state',
    choices: ['filled', 'tonal', 'outline', 'transparent'],
  });
  assert.deepEqual(fieldOn('ButtonComponent', 'loading'), { key: 'loading', kind: 'flag' });
  assert.deepEqual(fieldOn('ButtonComponent', 'progress'), { key: 'progress', kind: 'value', valueType: 'number' });
  assert.deepEqual(fieldOn('ButtonComponent', 'color'), { key: 'color', kind: 'theme' });
  assert.deepEqual(fieldOn('BannerComponent', 'heading'), { key: 'heading', kind: 'text' });
  const kinds = sdkInputFieldsOf('ButtonComponent').map(({ kind }) => kind);
  const order = ['state', 'theme', 'flag', 'value', 'text'];
  assert.deepEqual(
    kinds,
    kinds.toSorted((a, b) => order.indexOf(a) - order.indexOf(b)),
  );
});

test('an input no field can hold is left out, and so is one that only assistive technology hears', () => {
  const list = sdkClasses().filter(({ name }) => name.endsWith('Component'));
  for (const { name, inputs } of list) {
    for (const { key, kind } of sdkInputFieldsOf(name)) {
      const { type, values, open } = inputs[key];
      assert.ok(values ? !open : kind === 'theme' || /^(?:boolean|string|number|string \| number)$/u.test(type), key);
      assert.doesNotMatch(key, /^aria|Aria/u);
    }
  }
  assert.equal(fieldOn('CalendarComponent', 'min'), undefined);
  assert.deepEqual(sdkInputFieldsOf('NoSuchComponent'), []);
});

test('an input read only while the part is created is left out', () => {
  assert.equal(fieldOn('AccordionComponent', 'isOpenByDefault'), undefined);
  assert.deepEqual(fieldOn('AccordionComponent', 'isOpen'), { key: 'isOpen', kind: 'flag' });
});

test('a page hands over the fields of each SDK part it uses', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-sdk-inputs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const page = '<main><section data-section="a"><button et-button type="button">Los</button></section></main>';
  await writeSplitPage(root, { 'pages/start/page.html': page });
  const { sdkParts } = splitPartsIn(root, 'start', page);
  const part = sdkParts.find(({ id }) => id === 'button');
  assert.deepEqual(part.inputFields, { ButtonComponent: sdkInputFieldsOf('ButtonComponent') });
});

const DEFINITIONS = [
  { key: 'variant', kind: 'state', choices: ['filled', 'outline'] },
  { key: 'color', kind: 'theme' },
  { key: 'loading', kind: 'flag' },
  { key: 'label', kind: 'text' },
];
const THEMES = ['brand', 'neutral'];
const fieldsOf = (shown) => sdkInputsOf(DEFINITIONS, { shown, themes: THEMES }).fields;

test('a field starts with the drawn value, and one no drawn use has is left out', () => {
  const fields = fieldsOf([{ variant: { value: 'outline' }, color: {}, loading: { value: false } }]);
  assert.deepEqual(
    fields.map(({ key, kind, value }) => [key, kind, value]),
    [
      ['variant', 'state', 'outline'],
      ['color', 'state', undefined],
      ['loading', 'flag', false],
    ],
  );
  assert.deepEqual(fields[1].choices, [
    { value: 'brand', label: 'Brand' },
    { value: 'neutral', label: 'Neutral' },
  ]);
  assert.deepEqual(fieldsOf([]), []);
});

test('a field whose value differs between the shown uses starts empty and a trial goes to all of them', () => {
  const trial = sdkInputsOf(DEFINITIONS, {
    shown: [
      { variant: { value: 'outline' }, loading: { value: true } },
      { variant: { value: 'filled' }, loading: { value: true } },
    ],
    themes: THEMES,
  });
  assert.deepEqual(
    trial.fields.map(({ key, value }) => [key, value]),
    [
      ['variant', undefined],
      ['loading', true],
    ],
  );
  assert.deepEqual(changedInputValues(trial), {});
  assert.deepEqual(changedInputValues(setInputValue(trial, { key: 'variant', value: 'filled' })), {
    variant: 'filled',
  });
});

test('without registered colours there is no colour field', () => {
  assert.deepEqual(sdkInputsOf(DEFINITIONS, { shown: [{ color: {} }], themes: [] }).fields, []);
});
