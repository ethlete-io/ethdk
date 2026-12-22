import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameDiffOf } from './frame-diff.mjs';

const pictureOf = (changes = {}, { width = 6, height = 4 } = {}) => {
  const data = Buffer.alloc(width * height * 4, 100);
  for (const [at, value] of Object.entries(changes)) data[at] = value;

  return { width, height, data };
};
const channelAt = (x, y, channel) => (y * 6 + x) * 4 + channel;

test('a channel that differs by 1 of 255 is drawing noise, by 2 it is a difference', () => {
  for (const channel of [0, 1, 2, 3]) {
    const at = channelAt(2, 1, channel);
    for (const noise of [99, 101]) assert.equal(frameDiffOf(pictureOf(), pictureOf({ [at]: noise })), null);
    for (const change of [98, 102]) {
      assert.deepEqual(frameDiffOf(pictureOf(), pictureOf({ [at]: change })), {
        pixels: 1,
        box: { x: 2, y: 1, width: 1, height: 1 },
      });
    }
  }
});

test('a difference names the box around all its pixels, another size names both', () => {
  const changed = pictureOf({ [channelAt(1, 3, 0)]: 0, [channelAt(4, 1, 2)]: 255 });
  assert.deepEqual(frameDiffOf(pictureOf(), changed), { pixels: 2, box: { x: 1, y: 1, width: 4, height: 3 } });
  assert.deepEqual(frameDiffOf(pictureOf(), pictureOf({}, { width: 6, height: 5 })), {
    size: [
      { width: 6, height: 4 },
      { width: 6, height: 5 },
    ],
  });
});
