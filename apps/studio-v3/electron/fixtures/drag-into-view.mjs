const EDGE = 80;

/** The box once it stands still: a resize or a fit moves the canvas a moment later. */
const settledBoxOf = async (page, boxOf) => {
  let last = null;
  for (let same = 0; same < 5;) {
    const box = await boxOf();
    if (!box) return null;
    same = last && Math.abs(box.x - last.x) < 0.5 && Math.abs(box.y - last.y) < 0.5 ? same + 1 : 0;
    last = box;
    await page.waitForTimeout(50);
  }

  return last;
};

/** Drags the canvas like a person until the box `boxOf` returns stands clear of its edges; one in view moves nothing. */
export const dragIntoView = async (page, boxOf) => {
  const view = await page.locator('et-canvas').boundingBox();
  const at = await settledBoxOf(page, boxOf);
  if (!view || !at) return;
  const top = view.y + EDGE;
  const bottom = view.y + view.height - EDGE;
  if (at.y >= top && at.y + at.height <= bottom) return;
  const x = view.x + view.width / 2;
  const middle = view.y + view.height / 2;
  let left = middle - (at.y + at.height / 2);
  while (Math.abs(left) > 1) {
    const step = Math.sign(left) * Math.min(Math.abs(left), view.height / 2 - EDGE);
    await page.mouse.move(x, middle);
    await page.mouse.down();
    await page.mouse.move(x, middle + step, { steps: 5 });
    await page.mouse.up();
    left -= step;
  }
};
