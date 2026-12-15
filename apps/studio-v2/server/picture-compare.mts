import { crc32, deflateSync, inflateSync } from 'node:zlib';

export type Pixels = { width: number; height: number; data: Uint8Array };

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS: Record<number, number> = { 2: 3, 6: 4 };

const paeth = (left: number, up: number, upLeft: number) => {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);

  return toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft;
};

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what Playwright writes) to RGBA pixels. */
export const pixelsOfPng = (png: Buffer): Pixels => {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');

  let width = 0;
  let height = 0;
  let channels = 0;
  const compressed: Buffer[] = [];

  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);

    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = CHANNELS[body[9] ?? -1] ?? 0;
      if (body[8] !== 8 || !channels || body[12] !== 0) throw new Error('unsupported PNG format');
    } else if (type === 'IDAT') compressed.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(compressed));
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride;

    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? (rows[row + x - channels] ?? 0) : 0;
      const up = y > 0 ? (rows[row - stride + x] ?? 0) : 0;
      const upLeft = y > 0 && x >= channels ? (rows[row - stride + x - channels] ?? 0) : 0;
      const value = line[x] ?? 0;
      const predicted =
        filter === 1
          ? left
          : filter === 2
            ? up
            : filter === 3
              ? (left + up) >> 1
              : filter === 4
                ? paeth(left, up, upLeft)
                : 0;

      rows[row + x] = (value + predicted) & 0xff;
    }
  }

  if (channels === 4) return { width, height, data: rows };

  const data = new Uint8Array(width * height * 4);

  for (let pixel = 0; pixel < width * height; pixel++) {
    data.set(rows.subarray(pixel * 3, pixel * 3 + 3), pixel * 4);
    data[pixel * 4 + 3] = 255;
  }

  return { width, height, data };
};

/** The pixels of `picture` inside the integer rectangle `area`, which must lie within it. */
export const pixelsWithin = (
  picture: Pixels,
  area: { x: number; y: number; width: number; height: number },
): Pixels => {
  const data = new Uint8Array(area.width * area.height * 4);
  for (let row = 0; row < area.height; row++) {
    const from = ((area.y + row) * picture.width + area.x) * 4;
    data.set(picture.data.subarray(from, from + area.width * 4), row * area.width * 4);
  }

  return { width: area.width, height: area.height, data };
};

const ANTI_ALIASED_SHARE = 0.04;

const changeAt = (before: Pixels, after: Pixels, at: number) => {
  let change = 0;
  for (let channel = 0; channel < 4; channel++)
    change = Math.max(change, Math.abs((before.data[at + channel] ?? 0) - (after.data[at + channel] ?? 0)));

  return change;
};

const contrastAround = ({ width, height, data }: Pixels, x: number, y: number) => {
  let contrast = 0;

  for (let channel = 0; channel < 4; channel++) {
    let low = 255;
    let high = 0;

    for (let row = Math.max(y - 1, 0); row <= Math.min(y + 1, height - 1); row++)
      for (let column = Math.max(x - 1, 0); column <= Math.min(x + 1, width - 1); column++) {
        const value = data[(row * width + column) * 4 + channel] ?? 0;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    contrast = Math.max(contrast, high - low);
  }

  return contrast;
};

/**
 * Whether two pictures have the same size and every pixel within `tolerance` per channel, except anti-aliased ones up
 * to 4 % of the picture: a pixel whose 3x3 neighbourhood in either picture spans at least twice its change, so it lies on
 * an edge and only its blend moved. A shifted hard edge changes by its full contrast and never counts as anti-aliased.
 */
export const samePixels = (before: Pixels, after: Pixels, tolerance = 2) => {
  if (before.width !== after.width || before.height !== after.height) return false;

  const antiAliasedCap = Math.floor(before.width * before.height * ANTI_ALIASED_SHARE);
  let antiAliased = 0;

  for (let y = 0; y < before.height; y++)
    for (let x = 0; x < before.width; x++) {
      const change = changeAt(before, after, (y * before.width + x) * 4);

      if (change <= tolerance) continue;
      if (Math.max(contrastAround(before, x, y), contrastAround(after, x, y)) < 2 * change) return false;
      if (++antiAliased > antiAliasedCap) return false;
    }

  return true;
};

const chunkOf = (type: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);

  return Buffer.concat([head, body, tail]);
};

/** Encodes RGBA pixels as an 8-bit RGBA PNG. */
export const pngOfPixels = ({ width, height, data }: Pixels): Buffer => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);

  return Buffer.concat([
    SIGNATURE,
    chunkOf('IHDR', header),
    chunkOf('IDAT', deflateSync(raw)),
    chunkOf('IEND', Buffer.alloc(0)),
  ]);
};
