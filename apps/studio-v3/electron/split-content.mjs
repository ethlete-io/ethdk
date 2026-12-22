import { ownFilesOf, pageFilesOf } from './page.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { filledOf, knownFilesOf, knownIn } from './split-known.mjs';
import { signalStateOf } from './split-state.mjs';

/**
 * The files (`{ path: text }`) of the content `{ html, css, source }` of the further page `pageId`, split into sections and
 * components; a component the product `folder` has already is placed, not written again. `removed` are the folders of the
 * Bausteine that go with the page this one replaces. Without its `page.json`. Throws when no section can be split.
 */
export const contentSplitOf = (folder, pageId, whole, { kindOf, taken, removed = [] }) => {
  const content = signalStateOf(whole);
  const known = knownIn(folder).filter(({ id }) => !removed.includes(`components/${id}`));
  const split = splitComponentFilesOf(content, { page: pageId, kindOf, known, taken });
  const { page, html, css } = pageFilesOf(pageId);
  const own = ownFilesOf(pageId);
  const { [html]: contentHtml, [css]: contentCss, ...bausteine } = split.files;
  delete bausteine[page];
  if (!Object.keys(bausteine).some((path) => path.startsWith('elements/'))) throw new Error('no section to split');

  return {
    ...filledOf(bausteine),
    ...knownFilesOf([...split.components, ...split.widened]),
    [own.html]: contentHtml,
    [own.css]: contentCss,
    ...(content.source ? { [own.source]: content.source } : {}),
  };
};
