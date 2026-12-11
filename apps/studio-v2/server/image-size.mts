import { closeSync, openSync, readSync } from 'node:fs';
import { extname } from 'node:path';
import type { AssetDimensions } from './asset-groups.mts';

const dimensionsOfBytes = (head: Buffer, extension: string): AssetDimensions | null => {
  if (extension === '.png' && head.length >= 24 && head.toString('latin1', 1, 4) === 'PNG')
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };

  if (extension === '.gif' && head.length >= 10) return { width: head.readUInt16LE(6), height: head.readUInt16LE(8) };

  if (extension === '.webp' && head.length >= 30 && head.toString('latin1', 8, 12) === 'WEBP') {
    const format = head.toString('latin1', 12, 16);
    if (format === 'VP8X') return { width: head.readUIntLE(24, 3) + 1, height: head.readUIntLE(27, 3) + 1 };
    if (format === 'VP8L') {
      const bits = head.readUInt32LE(21);

      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (format === 'VP8 ') return { width: head.readUInt16LE(26) & 0x3fff, height: head.readUInt16LE(28) & 0x3fff };
  }

  if ((extension === '.jpg' || extension === '.jpeg') && head[0] === 0xff && head[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < head.length && head[offset] === 0xff) {
      const marker = head[offset + 1] ?? 0;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { width: head.readUInt16BE(offset + 7), height: head.readUInt16BE(offset + 5) };
      offset += 2 + head.readUInt16BE(offset + 2);
    }
  }

  return null;
};

/** The pixel size a png, gif, webp or jpeg file declares in its header; null for other formats or unreadable files. */
export const imageDimensionsOf = (file: string): AssetDimensions | null => {
  try {
    const fd = openSync(file, 'r');
    try {
      const head = Buffer.alloc(65536);
      const read = readSync(fd, head, 0, head.length, 0);

      return dimensionsOfBytes(head.subarray(0, read), extname(file).toLowerCase());
    } finally {
      closeSync(fd);
    }
  } catch {
    return null;
  }
};
