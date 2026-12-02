import { resolve } from 'path';
import { inflateSync } from 'zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { shootBuiltState } from './undesigned-sketch';

const REPO = resolve(__dirname, '../../../../../../..');
const pixelsOf = (png: Buffer) => {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const bytes = png[25] === 6 ? 4 : 3;
  const chunks: Buffer[] = [];

  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.toString('ascii', at + 4, at + 8) === 'IDAT')
      chunks.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));

  const raw = inflateSync(Buffer.concat(chunks));
  const row = width * bytes;
  const data = new Uint8Array(row * height);
  const at = (index: number) => data[index] ?? 0;

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)] ?? 0;

    for (let x = 0; x < row; x++) {
      const left = x >= bytes ? at(y * row + x - bytes) : 0;
      const up = y > 0 ? at((y - 1) * row + x) : 0;
      const upLeft = y > 0 && x >= bytes ? at((y - 1) * row + x - bytes) : 0;
      const p = left + up - upLeft;
      const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter] ?? 0;

      data[y * row + x] = ((raw[y * (row + 1) + 1 + x] ?? 0) + predictor) & 255;
    }
  }

  return { data, bytes };
};

const DESIGN_SAMPLE = { author: 'human', initials: 'H', text: 'design sample' };

describe('shootBuiltState on the committed Studio comment-row (B1064)', () => {
  let shot: Awaited<ReturnType<typeof shootBuiltState>>;

  beforeAll(async () => {
    const entry = readConfig(REPO)?.products?.['studio'];

    if (!entry) throw new Error(`${REPO} has no studio product`);

    shot = await shootBuiltState({
      target: REPO,
      product: resolveProduct({ target: REPO, name: 'studio', config: entry }),
      part: 'components/comment-row',
      state: 'pinned',
      props: DESIGN_SAMPLE,
      branch: '@if (pinned())',
    });
  }, 600_000);

  it('drives the built look from the inputs of a comment row in the live app', () => {
    expect(typeof shot === 'string' || Buffer.isBuffer(shot) ? shot : shot.props).toEqual(
      expect.objectContaining({
        thread: expect.objectContaining({ id: expect.any(String), author: expect.any(String) }),
        selected: false,
      }),
    );
  });

  it('draws the built look at the first width the part declares', () => {
    const picture = typeof shot === 'string' ? null : Buffer.isBuffer(shot) ? shot : shot.picture;

    expect(picture?.readUInt32BE(16)).toBe(320);
  });

  it('carries the app background behind the part, not the compare checkerboard (B1093)', () => {
    const picture = typeof shot === 'string' ? null : Buffer.isBuffer(shot) ? shot : shot.picture;

    if (!picture) throw new Error(`no picture: ${String(shot)}`);

    const { data, bytes } = pixelsOf(picture);
    const checker = new Set([150, 110]);
    let checkered = 0;

    for (let at = 0; at < data.length; at += bytes)
      if (data[at] === data[at + 1] && data[at] === data[at + 2] && checker.has(data[at] ?? -1)) checkered++;

    expect(checkered / (data.length / bytes)).toBeLessThan(0.01);
  });
});
