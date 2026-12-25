import { dataSetIdsIn } from './data-loops.mjs';
import { ownFilesOf, pageFilesOf } from './page.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { cutWithKnownOf } from './split-kept.mjs';
import { componentNamesIn, filledOf, knownFilesOf, knownIn } from './split-known.mjs';
import { withStandingOf } from './split-standing.mjs';
import { signalStateOf } from './split-state.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const knownFor = (folder, pageId, { html }, removed) =>
  withStandingOf(
    folder,
    knownIn(folder).filter(({ id }) => !removed.includes(`components/${id}`)),
    { next: { [ownFilesOf(pageId).html]: html }, removed },
  );

const contentCutOf = (pageId, whole, { taken, takenNames, known, sets, placed = [] }) => {
  const content = signalStateOf(whole);
  const split = splitComponentFilesOf(content, {
    page: pageId,
    known,
    taken,
    takenNames,
    sets,
    placed,
    isFinal: true,
  });
  const { page, html, css } = pageFilesOf(pageId);
  const own = ownFilesOf(pageId);
  const { [html]: contentHtml, [css]: contentCss, ...bausteine } = split.files;
  delete bausteine[page];
  const hasSection =
    Object.keys(bausteine).some((path) => path.startsWith('elements/')) ||
    placed.some((id) => whole.html.includes(` studio-element-${id}`));
  if (!hasSection) throw new Error('no section to split');
  const files = {
    ...filledOf({ ...bausteine, [own.html]: contentHtml }),
    ...knownFilesOf([...split.components, ...split.widened]),
    [own.css]: contentCss,
    ...(content.source ? { [own.source]: content.source } : {}),
  };

  return {
    files,
    reasons: split.reasons,
    refused: split.refused,
    cutHtml: content.html,
    taken: split.taken,
    changes: split.changes,
  };
};

/**
 * The files (`{ path: text }`) of the content `{ html, css, source }` of the further page `pageId`, split into sections and
 * components; a component the product `folder` has already is placed, not written again. `removed` are the folders of the
 * Bausteine that go with the page this one replaces. Without its `page.json`. Throws when no section can be split.
 */
export const contentSplitOf = (folder, pageId, whole, { taken, removed = [] }) =>
  contentCutOf(pageId, whole, {
    taken,
    takenNames: componentNamesIn(folder, removed),
    known: knownFor(folder, pageId, whole, removed),
    sets: dataSetIdsIn(folder),
  }).files;

/** `contentSplitOf` for a page as it was drawn: its simple css becomes Tailwind utilities. `newSets` are the ids of the data sets it brings along, `placed` those of the elements it may place: such a section stays as it is; `kept` are the ids of the components that are never widened; `reasons` says why a section stays, `refused` which structures. */
export const drawnContentSplitOf = async (
  folder,
  pageId,
  drawn,
  { taken, removed = [], newSets = [], placed = [], kept = [] },
) => {
  const known = knownFor(folder, pageId, drawn, removed).map((one) =>
    kept.includes(one.id) ? { ...one, key: null } : one,
  );
  const takenNames = componentNamesIn(folder, removed);
  const sets = [...dataSetIdsIn(folder), ...newSets];
  const { files, reasons, refused } = await cutWithKnownOf(drawn, {
    known,
    convert: (page) => tailwindPageOf(folder, page),
    cut: (page) => contentCutOf(pageId, page, { taken, takenNames, known, sets, placed }),
  });

  return { files, reasons, refused };
};
