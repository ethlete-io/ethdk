import { commentsMarkedAs } from './comments.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';
import { aimAt, changeTo, enterState, untouchedAimOf } from './states.mjs';

/** Call it under `serialized(folder)`, with the files of the folder kept as the current state: what is not kept is lost. */
export const goToState = async (dir, folder, id, { keeps = [] } = {}) => {
  const { next, remove, marks } = await changeTo(dir, folder, id, { keeps });
  const comments = await commentsMarkedAs(folder, marks);
  // Before the files: a stop from here on is finished by `finishStep`.
  await aimAt(dir, id, { keeps });
  await replaceFiles(folder, { next: { ...next, ...comments }, remove });
  await enterState(dir, id, { keeps });
};

/** Call it under `serialized(folder)`. */
export const finishStep = async (dir, folder) => {
  await finishReplaceFiles(folder);
  const aim = await untouchedAimOf(dir, folder);
  if (aim) await goToState(dir, folder, aim.id, aim);
};
