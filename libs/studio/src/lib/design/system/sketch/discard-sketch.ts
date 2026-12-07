import { resolve } from 'path';
import { addressSketchComments, resolveSketchEndComments } from '../comments/comment';
import { withProductLock } from '../product-lock';
import { journaled } from '../write-journal';
import { clearSketchReport, removeSketchDir, Sketch } from './sketch';
import { recordDiscard } from './discard-records';
import { noteSubSketchDiscard } from './sub-sketches';

/** The trimmed reason of a discard, or the refusal naming `--reason` when it is missing or blank. */
export const discardReasonOf = (raw: unknown): { reason: string } | { refusal: string } => {
  const reason = typeof raw === 'string' ? raw.trim() : '';

  return reason ? { reason } : { refusal: 'a discard needs a reason: pass --reason <why the sketch is dropped>' };
};

/** Deletes a sketch with all its variants and resolves the addressed comments on them and marks the open ones addressed, by `author` or the user. `reason` is journaled with the discard; a sub-sketch's also becomes a comment on its parent, which goes on without it. */
export const discardSketch = (options: {
  target: string;
  sketch: Sketch;
  author?: string;
  reason?: string;
}): string | null => {
  const { target, sketch } = options;
  const productDir = resolve(sketch.dir, '..', '..');

  journaled(
    { productDir, root: target, label: `discard of ${sketch.target}${options.reason ? `: ${options.reason}` : ''}` },
    () =>
      withProductLock(productDir, () => {
        resolveSketchEndComments({ sketch, note: `resolved by the discard of ${sketch.target}` });
        addressSketchComments({ sketch, reason: 'discard', author: options.author });
        removeSketchDir(sketch.dir);
        clearSketchReport({ checkout: target, sketch });
        if (options.reason && !noteSubSketchDiscard({ target, sketch, reason: options.reason }))
          recordDiscard({ productDir, record: { targets: sketch.targets ?? [sketch.target], reason: options.reason } });
      }),
  );

  return null;
};
