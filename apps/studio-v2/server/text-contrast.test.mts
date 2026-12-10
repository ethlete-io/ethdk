import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastLabelOf, lowContrastOf, type Rgba } from '../src/app/text-contrast.mts';

const paper: Rgba = [250, 246, 238, 1];
const ink: Rgba = [30, 30, 30, 1];
const stage: Rgba = [235, 235, 235, 1];
const body = { opacity: 1, base: [0, 0, 0, 1] as Rgba, fontPx: 16, weight: 400 };

test('dark text on paper passes, light stage text on paper fails with its ratio', () => {
  assert.equal(lowContrastOf({ ...body, text: ink, backgrounds: [paper] }), null);
  assert.deepEqual(lowContrastOf({ ...body, text: stage, backgrounds: [paper] }), { ratio: 1.1, required: 4.5 });
});

test('opacity on the text or an ancestor fades it toward its background', () => {
  const grey: Rgba = [110, 110, 110, 1];

  assert.equal(lowContrastOf({ ...body, text: grey, backgrounds: [paper] }), null);
  assert.ok(lowContrastOf({ ...body, opacity: 0.55, text: grey, backgrounds: [paper] }));
  assert.ok(lowContrastOf({ ...body, text: [110, 110, 110, 0.55], backgrounds: [paper] }));
});

test('the background is the first opaque layer, with translucent ones above it blended in', () => {
  const dark: Rgba = [20, 20, 30, 1];

  assert.equal(lowContrastOf({ ...body, text: ink, backgrounds: [[0, 0, 0, 0], paper, dark] }), null);
  assert.ok(lowContrastOf({ ...body, text: ink, backgrounds: [[0, 0, 0, 0.8], paper] }));
  assert.ok(lowContrastOf({ ...body, text: ink, backgrounds: [], base: dark }));
});

test('large text needs 3:1, from 24px or 18.66px bold', () => {
  const mid: Rgba = [130, 130, 130, 1];

  assert.equal(lowContrastOf({ ...body, fontPx: 24, text: mid, backgrounds: [paper] }), null);
  assert.equal(lowContrastOf({ ...body, fontPx: 19, weight: 700, text: mid, backgrounds: [paper] }), null);
  assert.equal(lowContrastOf({ ...body, fontPx: 19, text: mid, backgrounds: [paper] })?.required, 4.5);
});

test('invisible text has no contrast to report', () => {
  assert.equal(lowContrastOf({ ...body, opacity: 0, text: stage, backgrounds: [paper] }), null);
});

test('the label names the element, the measured and the needed ratio', () => {
  assert.equal(contrastLabelOf('p "Hallo"', { ratio: 2.1, required: 4.5 }), 'p "Hallo" 2.1:1 (braucht 4.5:1)');
});
