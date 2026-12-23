const NOISE = 1;

const isSame = (before, after, at) =>
  [0, 1, 2, 3].every((channel) => Math.abs(before.data[at + channel] - after.data[at + channel]) <= NOISE);

/** Where every picture (`{ width, height, data }`, four bytes a pixel) of `befores` differs from every one of `afters`: null while no pixel does, else the box of these pixels and their count, or both sizes when no two are of one size. A channel that differs by 1 of 255 is drawing noise. Several pictures of the same thing leave out what it does not draw the same way each time. */
export const steadyDiffOf = (befores, afters) => {
  const pairs = befores
    .flatMap((before) => afters.map((after) => [before, after]))
    .filter(([before, after]) => before.width === after.width && before.height === after.height);
  if (!pairs.length) {
    return { size: [befores[0], afters[0]].map(({ width, height }) => ({ width, height })) };
  }
  const [[{ width, data }]] = pairs;
  let pixels = 0;
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
  for (let at = 0; at < data.length; at += 4) {
    if (pairs.some(([before, after]) => isSame(before, after, at))) continue;
    const x = (at / 4) % width;
    const y = Math.floor(at / 4 / width);
    pixels++;
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  }

  return pixels ? { pixels, box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } } : null;
};

/** Where two pictures differ, as `steadyDiffOf` tells it. */
export const frameDiffOf = (before, after) => steadyDiffOf([before], [after]);
