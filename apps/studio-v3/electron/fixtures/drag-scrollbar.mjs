import { waitFor } from './canvas-app.mjs';

const partOf = async (page, frameId, part) => {
  const element = page.locator(`[data-scrollbar="${frameId}"] ${part}`);
  await waitFor(async () => ((await element.boundingBox())?.height ?? 0) > 0, `${part} of ${frameId}`, 10_000);

  return element.boundingBox();
};

/** Drags the scrollbar beside a frame until its page moved by `distance` of its own pixels; the pointer leaves the bar on the way. */
export const dragScrollbar = async (page, { frame, distance }) => {
  const frameId = await frame.getAttribute('data-frame-box');
  const [track, thumb] = [await partOf(page, frameId, '.et-scrollbar'), await partOf(page, frameId, '.et-scrollbar-thumb')];
  const room = await frame
    .locator('[data-frame-scroll]')
    .evaluate((scroller) => scroller.scrollHeight - scroller.clientHeight);
  const x = thumb.x + thumb.width / 2;
  const y = thumb.y + thumb.height / 2;
  const to = y + (distance / room) * (track.height - thumb.height);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, (y + to) / 2, { steps: 4 });
  await page.mouse.move(x - 60, to, { steps: 4 });
  await page.mouse.up();
};
