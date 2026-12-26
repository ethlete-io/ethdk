import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { waitFor } from './canvas-app.mjs';

/** The one color of the first picture of `clip.mp4` and `clip.webm`; it changes all the time they run. */
const FIRST_PICTURE = [253, 0, 0];
const NEAR = 24;
const RESTS_FOR_MS = 1_500;

const stateOf = (video) =>
  video.evaluate(({ paused, currentTime, muted, loop, readyState, currentSrc, error }) => ({
    paused,
    currentTime,
    muted,
    loop,
    readyState,
    currentSrc,
    fault: error?.message,
  }));

const pictureOf = (video) => video.screenshot({ timeout: 5_000 }).catch(() => null);

const middleOf = (png) => {
  const { width, height, data } = PNG.sync.read(png);
  const at = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;

  return [...data.subarray(at, at + 3)];
};

const showsFirstPicture = async (video) => {
  const png = await pictureOf(video);

  return !!png && middleOf(png).every((value, channel) => Math.abs(value - FIRST_PICTURE[channel]) <= NEAR);
};

const waitForVideo = (video, isTrue, what) =>
  waitFor(isTrue, what, 20_000).catch(async (error) => {
    throw new Error(`${error.message}: ${JSON.stringify(await stateOf(video))}`);
  });

/** Waits until `video` is loaded and shows its first picture, then makes sure that it stays there. */
export const seenResting = async (video, what) => {
  await video.waitFor({ timeout: 60_000 });
  await waitForVideo(video, async () => (await stateOf(video)).readyState >= 2, `${what} is loaded`);
  await waitForVideo(video, () => showsFirstPicture(video), `${what} shows its first picture`);
  await video.page().waitForTimeout(RESTS_FOR_MS);
  const { paused, currentTime } = await stateOf(video);
  assert.deepEqual({ paused, currentTime }, { paused: true, currentTime: 0 }, `${what} rests`);
  assert.ok(await showsFirstPicture(video), `${what} still shows its first picture`);
};

/** Waits until the drawn pixels of `video` change, so a person sees it move. */
export const seenMoving = async (video, what) => {
  await video.waitFor({ timeout: 60_000 });
  let last = await pictureOf(video);
  const hasMoved = async () => {
    const before = last;
    last = await pictureOf(video);

    return before && last && !last.equals(before);
  };
  await waitForVideo(video, hasMoved, `${what} moves`);
  const { muted, loop } = await stateOf(video);
  assert.deepEqual({ muted, loop }, { muted: true, loop: true }, `${what} is silent and loops`);
};
