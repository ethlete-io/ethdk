import { dirname, join, relative, sep } from 'node:path';
import { draftStatesOf, withClassHead, writtenPathOf } from './page-draft.mjs';
import { roundOfPath, variantOfPath } from './round-starts.mjs';
import { writeDraft } from './shown-copy.mjs';

/** Shows each new section or component alternative in its frame while a chat agent writes its template. `isGrowing(productId, path)` tells whether the round of `path` stands as frames in work, `pageIdOf(session)` the page its chat shows. */
export const roundDraftsOf = ({ isGrowing, pageIdOf, refresh, everyMs }) => {
  const writersOf = new WeakMap();

  const draft = async (session, path, html) => {
    const { root, productId, key } = session;
    const variant = variantOfPath(path);
    const isWanted = () => isGrowing(productId, path);
    if (!isWanted()) return;
    try {
      await writeDraft(join(root, productId), {
        dir: dirname(path),
        texts: { [path]: html },
        isMeant: (one) => variantOfPath(one) === variant,
        complete: (files, copy) =>
          files.has(`${variant}.json`)
            ? withClassHead(files, {
                copy,
                dir: dirname(path),
                id: roundOfPath(path).variantId,
                pageId: roundOfPath(path).pageId ?? pageIdOf(session),
              })
            : null,
        isWanted,
      });
    } catch (error) {
      console.error(`Studio v3: the draft of ${variant} is not shown: ${error.message}`);
    }
    if (isWanted()) void refresh(key, productId);
  };

  const writerOf = (session, path) => {
    if (!writersOf.has(session)) writersOf.set(session, new Map());
    const writers = writersOf.get(session);
    if (!writers.has(path))
      writers.set(
        path,
        draftStatesOf({ isTemplate: () => true, write: (html) => void draft(session, path, html), everyMs }),
      );

    return writers.get(path);
  };

  /** Takes the input of a `Write` of `session` as far as it has come; false when it is no template of such a round. */
  return (session, part) => {
    const file = writtenPathOf(part.json);
    if (!file) return;
    const path = session.productId ? relative(join(session.root, session.productId), file).split(sep).join('/') : '';
    if (!path.endsWith('.html') || roundOfPath(path)?.kind !== 'section' || path !== `${variantOfPath(path)}.html`)
      return false;

    return writerOf(session, path)(part);
  };
};
