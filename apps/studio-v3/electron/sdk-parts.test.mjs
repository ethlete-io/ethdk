import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { sdkDocFilesIn } from './sdk-docs.mjs';
import { SDK_INPUT_LIST_FILE } from './sdk-input-list.mjs';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf } from './sdk-part-inputs.mjs';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import { generatedOf } from './sdk-part-hosts.mjs';

const VARIANT = { id: 'a', name: 'A', direction: 'x' };

const readFileSyncOf = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

test('the generated SDK inputs match the registry', async () => {
  const generated = await generatedOf();
  const hint = 'node apps/studio-v3/electron/sdk-part-hosts.mjs';
  assert.equal(await readFile(SDK_PART_INPUTS_FILE, 'utf8'), generated.inputs, hint);
});

test('input values and defaults are read from the SDK component, through its host directives too', async () => {
  const inputs = await sdkPartInputsOf({
    button: { component: 'ButtonComponent', inputs: { size: {} } },
    track: { component: 'ScrollableComponent', inputs: { itemSize: { about: { half: 'two' } } } },
  });

  assert.deepEqual(inputs.button.size, { values: ['xs', 'sm', 'md', 'lg', 'xl'], fallback: 'md' });
  assert.deepEqual(inputs.track.itemSize, {
    values: ['auto', 'same', 'half', 'third', 'quarter', 'full'],
    fallback: 'auto',
    about: { half: 'two' },
  });
  await assert.rejects(
    sdkPartInputsOf({ button: { component: 'ButtonComponent', inputs: { sparkle: {} } } }),
    /ButtonComponent\.sparkle is no input/u,
  );
  await assert.rejects(
    sdkPartInputsOf({ button: { component: 'ButtonComponent', inputs: { size: { about: { huge: 'x' } } } } }),
    /about names huge, not an SDK value/u,
  );
});

test('a product on the SDK gets one example per kind, one without it none, and neither a record, tier or studio-part', () => {
  const prompt = instructionsOf(true);
  const examples = JSON.parse(readFileSyncOf('sdk-tag-examples.json'));

  for (const text of [
    prompt,
    pageInstructionsOf(true),
    instructionsOf(false),
    pageInstructionsOf(false),
    workerPromptOf(VARIANT, [VARIANT], '/nonexistent'),
  ])
    assert.doesNotMatch(text, /studio-part|studio-role|parts\.json|appearance` as|headless too|<!-- /u);
  for (const [kind, { html }] of Object.entries(examples)) assert.equal(prompt.split(html).length, 2, kind);
  for (const { html } of Object.values(examples)) assert.ok(!instructionsOf(false).includes(html), html);
  assert.match(prompt, /- button: .*`size` xs\|sm\|md\|lg\|xl/u);
});

test('a prompt marker without a block, and a block without a marker, throw', () => {
  assert.equal(filledPromptOf('a\n<!-- block:x -->\nb', { x: () => 'X' }), 'a\nX\nb');
  assert.throws(() => filledPromptOf('<!-- block:y -->', {}), /block:y/u);
  assert.throws(() => filledPromptOf('text', { z: () => '' }), /without a marker: z/u);
});

test('the generated SDK input list holds the static attributes each part reads', () => {
  const { parts } = JSON.parse(readFileSync(SDK_INPUT_LIST_FILE, 'utf8'));
  const classes = Object.assign({}, ...Object.values(parts).map((part) => part.classes));
  assert.deepEqual(classes.ProgressBarComponent.staticAttributes, ['aria-label']);
  assert.deepEqual(classes.SpinnerComponent.staticAttributes, ['aria-label']);
  assert.deepEqual(classes.ButtonComponent.staticAttributes, ['tabindex']);
  assert.ok(classes.SelectTriggerDirective.staticAttributes.includes('aria-label'));
  assert.ok(classes.CheckboxComponent.staticAttributes.includes('value'));
  assert.deepEqual(classes.DescriptionComponent.staticAttributes, ['id']);
  assert.ok(classes.SelectComponent.inputs['aria-label']);
  assert.ok(classes.InputComponent.inputs.disabled, 'an input from a spread constant');
});

test('the generated SDK input list matches the SDK sources and holds the settings no kind names', async () => {
  const committed = await readFile(SDK_INPUT_LIST_FILE, 'utf8');
  const { list, docs } = await generatedOf();
  const hint = 'node apps/studio-v3/electron/sdk-part-hosts.mjs';
  assert.equal(committed, list, hint);
  assert.deepEqual((await sdkDocFilesIn()).sort(), Object.keys(docs).sort(), hint);
  for (const [file, text] of Object.entries(docs)) assert.equal(await readFile(file, 'utf8'), text, hint);

  const { scrollable, button } = JSON.parse(committed).parts;
  const inputs = scrollable.classes.ScrollableComponent.inputs;
  assert.deepEqual(
    { type: inputs.renderMasks.type, default: inputs.renderMasks.default },
    { type: 'boolean', default: true },
  );
  assert.equal(inputs.itemSize.perScreenSize, true);
  assert.ok(inputs.itemSize.values.includes('quarter'));
  assert.equal(inputs.renderMasks.perScreenSize, undefined);
  const buttons = scrollable.classes.ScrollableButtonsDirective.inputs.etScrollableButtons.fields;
  assert.equal(buttons.enabled.perScreenSize, true);
  assert.ok(buttons.position.values.includes('footer'));
  assert.ok(scrollable.variables.includes('--et-scrollable-buttons-offset'));
  assert.ok(button.classes.ButtonComponent.inputs.variant.values.includes('tonal'));
  assert.ok(button.classes.ButtonComponent.inputs.color, 'an input forwarded from a host directive');
});
