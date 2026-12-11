import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { generateSizes } from './generate-sizes.mts';

const pngOf = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3b82f6' } })
    .png()
    .toBuffer();

test('a png source yields webp outputs at the requested widths with the aspect kept', async () => {
  const sizes = await generateSizes(await pngOf(1600, 2400), [200, 400]);

  assert.deepEqual(
    sizes.map(({ width, height }) => [width, height]),
    [
      [200, 300],
      [400, 600],
    ],
  );
  for (const { bytes } of sizes) assert.equal((await sharp(bytes).metadata()).format, 'webp');
});

test('a width above the source width is capped, never upscaled', async () => {
  const sizes = await generateSizes(await pngOf(300, 450), [200, 800]);

  assert.deepEqual(
    sizes.map(({ width, height }) => [width, height]),
    [
      [200, 300],
      [300, 450],
    ],
  );
});
