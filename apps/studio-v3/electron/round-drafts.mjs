import { dirname, join, relative, sep } from 'node:path';
import { layoutVariantOf } from './page.mjs';
import { draftStatesOf, withClassHead, writtenPathOf } from './page-draft.mjs';
import { roundOfPath, variantOfPath } from './round-starts.mjs';
import { writeDraft } from './shown-copy.mjs';

const GROWING = ['layout', 'section'];

const isReadable = (json, { kind, variantId }, html) => {
  if (kind !== 'layout') return true;
  try {
    return !!layoutVariantOf(json, variantId, { html, css: '' });
  } catch {
    return false;
  }
};

/** Shows the unfinished template `html` of the round file `path` in the shown copy of the product `folder`; `texts` holds files of the variant that are not written yet. A piece Studio cannot draw leaves the last picture. */
export const showDraft = async (folder, { path, html, texts = {}, pageId = null, isWanted }) => {
  const variant = variantOfPath(path);
  const round = roundOfPath(path);
  try {
    await writeDraft(folder, {
      dir: dirname(path),
      texts: { ...texts, [path]: html },
      isMeant: (one) => variantOfPath(one) === variant,
      complete: (files, copy) => {
        const json = files.get(`${variant}.json`);
        if (!json || !isReadable(String(json), round, html)) return null;

        return withClassHead(files, {
          copy,
          dir: dirname(path),
          id: round.variantId,
          pageId: round.pageId ?? pageId,
        });
      },
      isWanted,
    });
  } catch (error) {
    console.error(`Studio v3: the draft of ${variant} is not shown: ${error.message}`);
  }
};

/** Shows each new page, section or component option in its frame while a chat agent writes its template. `isGrowing(productId, path)` tells whether the round of `path` stands as frames in work, `pageIdOf(session)` the page its chat shows. */
export const roundDraftsOf = ({ isGrowing, pageIdOf, refresh, everyMs }) => {
  const writersOf = new WeakMap();

  const draft = async (session, path, html) => {
    const { root, productId, key } = session;
    const isWanted = () => isGrowing(productId, path);
    if (!isWanted()) return;
    await showDraft(join(root, productId), { path, html, pageId: pageIdOf(session), isWanted });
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
    if (!GROWING.includes(roundOfPath(path)?.kind) || path !== `${variantOfPath(path)}.html`) return false;

    return writerOf(session, path)(part);
  };
};
