import { dataSetIdsIn } from './data-loops.mjs';
import { ownFilesOf, pageFilesOf } from './page.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { cutWithKnownOf } from './split-kept.mjs';
import { filledOf, knownFilesOf, knownIn } from './split-known.mjs';
import { signalStateOf } from './split-state.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const knownFor = (folder, removed) => knownIn(folder).filter(({ id }) => !removed.includes(`components/${id}`));

const contentCutOf = (pageId, whole, { kindOf, taken, known, sets }) => {
  const content = signalStateOf(whole);
  const split = splitComponentFilesOf(content, { page: pageId, kindOf, known, taken, sets });
  const { page, html, css } = pageFilesOf(pageId);
  const own = ownFilesOf(pageId);
  const { [html]: contentHtml, [css]: contentCss, ...bausteine } = split.files;
  delete bausteine[page];
  if (!Object.keys(bausteine).some((path) => path.startsWith('elements/'))) throw new Error('no section to split');
  const files = {
    ...filledOf(bausteine),
    ...knownFilesOf([...split.components, ...split.widened]),
    [own.html]: contentHtml,
    [own.css]: contentCss,
    ...(content.source ? { [own.source]: content.source } : {}),
  };

  return { files, reasons: split.reasons, cutHtml: content.html, taken: split.taken };
};

/**
 * The files (`{ path: text }`) of the content `{ html, css, source }` of the further page `pageId`, split into sections and
 * components; a component the product `folder` has already is placed, not written again. `removed` are the folders of the
 * Bausteine that go with the page this one replaces. Without its `page.json`. Throws when no section can be split.
 */
export const contentSplitOf = (folder, pageId, whole, { kindOf, taken, removed = [] }) =>
  contentCutOf(pageId, whole, { kindOf, taken, known: knownFor(folder, removed), sets: dataSetIdsIn(folder) }).files;

/** `contentSplitOf` for a page as it was drawn: its simple css becomes Tailwind utilities. `reasons` says why a section stays. */
export const drawnContentSplitOf = async (folder, pageId, drawn, { kindOf, taken, removed = [] }) => {
  const known = knownFor(folder, removed);
  const sets = dataSetIdsIn(folder);
  const { files, reasons } = await cutWithKnownOf(drawn, {
    known,
    convert: (page) => tailwindPageOf(folder, page),
    cut: (page) => contentCutOf(pageId, page, { kindOf, taken, known, sets }),
  });

  return { files, reasons };
};
