const NOISE = 1;

/** Where two pictures (`{ width, height, data }`, four bytes a pixel) differ: null while no channel differs by more than 1 of 255, which is drawing noise, else the box of the differing pixels and their count, or both sizes. */
export const frameDiffOf = (before, after) => {
  if (before.width !== after.width || before.height !== after.height) {
    return { size: [before, after].map(({ width, height }) => ({ width, height })) };
  }
  let pixels = 0;
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
  for (let at = 0; at < before.data.length; at += 4) {
    if ([0, 1, 2, 3].every((channel) => Math.abs(before.data[at + channel] - after.data[at + channel]) <= NOISE)) {
      continue;
    }
    const x = (at / 4) % before.width;
    const y = Math.floor(at / 4 / before.width);
    pixels++;
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  }

  return pixels ? { pixels, box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } } : null;
};
