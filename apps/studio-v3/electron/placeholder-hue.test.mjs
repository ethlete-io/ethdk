import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeholderHueOf, placeholderStyleOf } from '../src/app/picture-placeholder.ts';

test('a placeholder hue is stable per asset id and differs between the Tomflix assets', () => {
  const ids = ['highlight-cover', 'highlight-titel-art', 'neu-cover', 'serie-szenenbild', 'serie-titel-art'];
  const hues = ids.map(placeholderHueOf);
  assert.deepEqual(hues, ids.map(placeholderHueOf));
  for (const [index, hue] of hues.entries()) {
    for (const other of hues.slice(index + 1)) {
      const apart = Math.min(Math.abs(hue - other), 360 - Math.abs(hue - other));
      assert.ok(apart >= 12, `${ids[index]} ${hue} and ${other} are apart`);
    }
  }
  assert.match(placeholderStyleOf('neu-cover')['background-image'] ?? '', /oklch/);
});
