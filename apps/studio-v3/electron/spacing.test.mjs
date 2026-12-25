import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { laterStepOf } from './questions.mjs';
import { adoptedScaleOf, scaleRoundOf, spacingCssOf, spacingRoundNumberOf } from './spacing.mjs';

const fixture = readFileSync(new URL('./fixtures/spacing-round-1.json', import.meta.url), 'utf8');

test('a real spacing round keeps its scales, recommendation, steps and radii', () => {
  const round = scaleRoundOf(fixture, 1);
  const raw = JSON.parse(fixture);

  assert.equal(round.scales.length, raw.scales.length);
  assert.equal(round.scales.filter((scale) => scale.recommended).length, 1);
  assert.deepEqual(
    round.scales.map((scale) => scale.steps.map((step) => step * scale.base)),
    raw.scales.map((scale) => scale.steps.map((step) => step * scale.base)),
  );
  assert.deepEqual(round.scales[1].radius, { sm: 8, md: 12, lg: 16 });
});

test('the scales of a real round differ in their page margin or section gap', () => {
  const sizes = scaleRoundOf(fixture, 1).scales.map((scale) => `${scale.base}:${scale.steps.join(',')}`);

  assert.equal(new Set(sizes).size, sizes.length);
});

test('spacing round file names give their number and never match another round', () => {
  assert.equal(spacingRoundNumberOf('spacing-round-3.json'), 3);
  assert.equal(spacingRoundNumberOf('typography-round-1.json'), null);
  assert.equal(spacingRoundNumberOf('round-1.json'), null);
});

test('an adopted scale becomes the SDK spacing base, seven steps and radius tokens', () => {
  const scale = JSON.parse(fixture).scales[1];
  const adopted = adoptedScaleOf(JSON.stringify({ round: 1, ...scale }));
  const css = spacingCssOf(adopted);

  assert.equal(adopted.round, 1);
  assert.match(css, /--et-spacing: 4px;/);
  assert.match(css, /--space-1: calc\(var\(--et-spacing\) \* 2\);/);
  assert.match(css, /--space-7: calc\(var\(--et-spacing\) \* 16\);/);
  assert.match(css, /--et-radius-sm: 8px;/);
  assert.match(css, /--et-radius-md: 12px;/);
  assert.match(css, /--et-radius-lg: 16px;/);
  assert.throws(() => adoptedScaleOf(JSON.stringify(scale)), /"round" fehlt/);
});

test('adopted fonts move the guide to Abstände', () => {
  assert.equal(laterStepOf('schrift', 'abstaende'), 'abstaende');
  assert.equal(laterStepOf('abstaende', 'farben'), 'abstaende');
});

test('full pill buttons with squarer cards pass and become radius tokens', () => {
  const data = JSON.parse(fixture);
  data.scales[0].radius = { sm: 999, md: 999, lg: 4 };
  const [scale] = scaleRoundOf(JSON.stringify(data), 2).scales;
  const css = spacingCssOf(scale);

  assert.deepEqual(scale.radius, { sm: 999, md: 999, lg: 4 });
  assert.match(css, /--et-radius-md: 999px;/);
  assert.match(css, /--et-radius-lg: 4px;/);
});

test('steps in any order, a base above 8 and a gap above 64px pass', () => {
  const data = JSON.parse(fixture);
  Object.assign(data.scales[0], { base: 12, steps: [1, 2, 3, 3, 6, 10, 2] });

  assert.deepEqual(scaleRoundOf(JSON.stringify(data), 2).scales[0].steps, [1, 2, 3, 3, 6, 10, 2]);
});

test('the agent prompt sets no radius cap, radius order or spacing range', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.doesNotMatch(prompt, /0 to 32|`sm` ≤ `md`|between 2 and 64|from 2 to 8|400, 500, 600, 700 or 800/);
});

test('invalid spacing rounds are refused with a readable reason', () => {
  const data = JSON.parse(fixture);
  const [first, second] = data.scales;
  const withScales = (scales) => JSON.stringify({ ...data, scales });
  const refused = (change, reason) =>
    assert.throws(() => scaleRoundOf(withScales([{ ...first, ...change }, second]), 1), reason);

  assert.doesNotThrow(() => scaleRoundOf(withScales([first]), 1));
  assert.throws(() => scaleRoundOf(withScales([]), 1), /ein bis vier/);
  assert.throws(() => scaleRoundOf(withScales([first, first]), 1), /eigene "id"/);
  refused({ base: 0 }, /base muss eine Zahl über 0/);
  refused({ base: '4px' }, /base muss eine Zahl über 0/);
  refused({ steps: [1, 2, 3] }, /genau 7 Stufen/);
  refused({ steps: [1, 2, 3, -1, 6, 10, 12] }, /steps\[3\] muss eine Zahl ab 0/);
  refused({ radius: { sm: 4, md: 8 } }, /radius\.lg/);
});

test('a scale whose base or product overflows to Infinity is refused, a large finite one passes', () => {
  const data = JSON.parse(fixture);
  const [first, second] = data.scales;
  const withFirst = (change) => JSON.stringify({ ...data, scales: [{ ...first, ...change }, second] });

  assert.throws(() => scaleRoundOf(withFirst({ base: 1 }).replace('"base":1,', '"base":1e999,'), 1), /base/);
  assert.throws(() => scaleRoundOf(withFirst({ base: 1e308, steps: [1, 2, 3, 4, 5, 6, 7] }), 1), /steps\[1\]/);
  assert.equal(scaleRoundOf(withFirst({ base: 20, steps: [1, 2, 3, 4, 10, 12, 16] }), 1).scales[0].base, 20);
});
