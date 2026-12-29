import { commentsMarkedAs } from './comments.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';
import { aimAt, changeTo, enterState, untouchedAimOf } from './states.mjs';

/**
 * Call it under `serialized(folder)`, with the files of the folder kept as the current state: what is not kept is lost.
 * While an agent works in it, name its files with `isOwn` and the `shown` copy instead; `offStatesOf` says where it cannot go, and such a step is refused with `busyText`. `begins` runs once the step is sure to go, before the first file changes. Resolves with the paths it wrote.
 */
export const goToState = async (
  dir,
  folder,
  id,
  { keeps = [], isOwn = null, busyText, shown = folder, begins = () => undefined } = {},
) => {
  const { next, remove, marks } = await changeTo(dir, folder, id, { keeps, isOwn, busyText });
  begins();
  const comments = await commentsMarkedAs(folder, marks);
  // Before the files: a stop from here on is finished by `finishStep`.
  await aimAt(dir, id, { keeps });
  await replaceFiles(shown, { into: folder, next: { ...next, ...comments }, remove });
  await enterState(dir, id, { keeps });

  return Object.keys(next);
};

/** Call it under `serialized(folder)`. */
export const finishStep = async (dir, folder) => {
  await finishReplaceFiles(folder);
  const aim = await untouchedAimOf(dir, folder);
  if (aim) await goToState(dir, folder, aim.id, aim);
};
