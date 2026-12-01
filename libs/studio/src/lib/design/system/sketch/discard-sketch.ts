import { resolve } from 'path';
import { addressSketchComments, resolveSketchEndComments } from '../comments/comment';
import { withProductLock } from '../product-lock';
import { journaled } from '../write-journal';
import { clearSketchReport, removeSketchDir, Sketch } from './sketch';

/** Deletes a sketch with all its variants and resolves the addressed comments on them and marks the open ones addressed, by `author` or the user. */
export const discardSketch = (options: { target: string; sketch: Sketch; author?: string }): string | null => {
  const { target, sketch } = options;
  const productDir = resolve(sketch.dir, '..', '..');

  journaled({ productDir, root: target, label: `discard of ${sketch.target}` }, () =>
    withProductLock(productDir, () => {
      resolveSketchEndComments({ sketch, note: `resolved by the discard of ${sketch.target}` });
      addressSketchComments({ sketch, reason: 'discard', author: options.author });
      removeSketchDir(sketch.dir);
      clearSketchReport({ checkout: target, sketch });
    }),
  );

  return null;
};
