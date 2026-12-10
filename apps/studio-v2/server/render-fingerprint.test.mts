/// <reference lib="dom" />

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interactionDifferenceOf, renderFingerprintOf } from '../src/app/change/render-fingerprint.ts';

const fingerprintWith = (styles: Record<string, string>) => {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () =>
    ({ getPropertyValue: (name: string) => styles[name] ?? '' }) as CSSStyleDeclaration;

  try {
    const link = { tagName: 'A', children: [], childNodes: [] } as unknown as Element;

    return renderFingerprintOf(link);
  } finally {
    globalThis.getComputedStyle = original;
  }
};

test('a focus-visible outline changes the render fingerprint', () => {
  assert.notEqual(
    fingerprintWith({ 'outline-style': 'none', 'outline-width': '0px' }),
    fingerprintWith({ 'outline-style': 'solid', 'outline-width': '2px' }),
  );
});

test('an active transform changes the render fingerprint', () => {
  assert.notEqual(fingerprintWith({ transform: 'none' }), fingerprintWith({ transform: 'matrix(1, 0, 0, 1, 0, 2)' }));
});

test('a rest color change does not also count as a state change when hover still uses the same color', () => {
  const before = interactionDifferenceOf({ plain: '', looks: [['black']] }, { plain: '', looks: [['blue']] });
  const after = interactionDifferenceOf({ plain: '', looks: [['red']] }, { plain: '', looks: [['blue']] });

  assert.deepEqual(before, after);
});

test('a state can remove generated content', () => {
  assert.deepEqual(interactionDifferenceOf({ plain: '', looks: [['"•"']] }, { plain: '', looks: [[]] }), [
    [0, 0, ''],
  ]);
});
