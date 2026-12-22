const CHANNEL_TOLERANCE = 8;
const PIXEL_SHARE = 0.0002;

/** How two BGRA bitmaps of the same frame differ: `same` while their sizes match and at most 0.02 % of the pixels differ by more than 8 in a channel. */
export function bitmapDiffOf(before, after) {
  if (before.width !== after.width || before.height !== after.height) {
    return { same: false, pixels: null, size: [before.width, before.height, after.width, after.height] };
  }
  let pixels = 0;
  let box = null;
  for (let at = 0; at < before.bitmap.length; at += 4) {
    for (let channel = 0; channel < 4; channel++) {
      if (Math.abs(before.bitmap[at + channel] - after.bitmap[at + channel]) > CHANNEL_TOLERANCE) {
        pixels++;
        const x = (at / 4) % before.width;
        const y = Math.floor(at / 4 / before.width);
        box = box
          ? {
              left: Math.min(box.left, x),
              top: Math.min(box.top, y),
              right: Math.max(box.right, x),
              bottom: Math.max(box.bottom, y),
            }
          : { left: x, top: y, right: x, bottom: y };
        break;
      }
    }
  }

  return { same: pixels <= before.width * before.height * PIXEL_SHARE, pixels, box };
}
