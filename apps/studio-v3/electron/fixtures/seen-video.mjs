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

const watched = (video) => {
  const seen = {};
  const pictureOf = () =>
    video.screenshot({ timeout: 5_000 }).then(
      (png) => (seen.picture = png),
      (error) => {
        seen.shotError = error.message;

        return null;
      },
    );
  const sight = async () =>
    JSON.stringify({
      ...(await stateOf(video)),
      middle: seen.picture && middleOf(seen.picture),
      shotError: seen.shotError,
    });

  return { pictureOf, sight };
};

const middleOf = (png) => {
  const { width, height, data } = PNG.sync.read(png);
  const at = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;

  return [...data.subarray(at, at + 3)];
};

const showsFirstPicture = async (pictureOf) => {
  const png = await pictureOf();

  return !!png && middleOf(png).every((value, channel) => Math.abs(value - FIRST_PICTURE[channel]) <= NEAR);
};

const waitForVideo = (sight, isTrue, what) =>
  waitFor(isTrue, what, 20_000).catch(async (error) => {
    throw new Error(`${error.message}: ${await sight()}`);
  });

/** Waits until `video` is loaded and shows its first picture, then makes sure that it stays there. */
export const seenResting = async (video, what) => {
  await video.waitFor({ timeout: 60_000 });
  const { pictureOf, sight } = watched(video);
  await waitForVideo(sight, async () => (await stateOf(video)).readyState >= 2, `${what} is loaded`);
  await waitForVideo(sight, () => showsFirstPicture(pictureOf), `${what} shows its first picture`);
  await video.page().waitForTimeout(RESTS_FOR_MS);
  const { paused, currentTime } = await stateOf(video);
  assert.deepEqual({ paused, currentTime }, { paused: true, currentTime: 0 }, `${what} rests`);
  if (!(await showsFirstPicture(pictureOf))) assert.fail(`${what} still shows its first picture: ${await sight()}`);
};

/** Waits until the drawn pixels of `video` change, so a person sees it move. */
export const seenMoving = async (video, what) => {
  await video.waitFor({ timeout: 60_000 });
  const { pictureOf, sight } = watched(video);
  let last = await pictureOf();
  const hasMoved = async () => {
    const before = last;
    last = await pictureOf();

    return before && last && !last.equals(before);
  };
  await waitForVideo(sight, hasMoved, `${what} moves`);
  const { muted, loop } = await stateOf(video);
  assert.deepEqual({ muted, loop }, { muted: true, loop: true }, `${what} is silent and loops`);
};
