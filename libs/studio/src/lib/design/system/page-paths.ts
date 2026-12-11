export type PageEntry = { part: string; route?: string | null };

const PAGE_LAYER = 'pages/';
const START_PAGE = 'start';

/** A site path with one leading and no trailing slash: `/kontakt/` and `kontakt` are `/kontakt`, `` is `/`. */
export const trimmedPagePath = (path: string) => '/' + path.replace(/^\/+|\/+$/gu, '');

/** Whether a part is a page: it sits in the `pages/` layer. */
export const isPagePart = (part: string | null | undefined) => !!part?.startsWith(PAGE_LAYER);

/**
 * The page a site path opens: a page's declared `route` wins, else `/` is `pages/start` and `/<name>` is
 * `pages/<name>`. Null when no page matches.
 */
export const pageOfPath = <T extends PageEntry>(path: string, pages: readonly T[]): T | null => {
  const wanted = trimmedPagePath(path);
  const pageList = pages.filter((page) => isPagePart(page.part));
  const routed = pageList.find((page) => page.route && trimmedPagePath(page.route) === wanted);
  if (routed) return routed;

  const name = wanted === '/' ? START_PAGE : wanted.slice(1);

  return pageList.find((page) => !page.route && page.part === PAGE_LAYER + name) ?? null;
};
