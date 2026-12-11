export type LinkTarget =
  { kind: 'external'; href: string } | { kind: 'internal'; path: string } | { kind: 'anchor' } | { kind: 'none' };

export type PageEntry = { part: string; route?: string | null };

const PAGE_LAYER = 'pages/';
const START_PAGE = 'start';

const trimmedPath = (path: string) => '/' + path.replace(/^\/+|\/+$/gu, '');

export const linkTargetOf = (href: string | null, studioOrigin: string): LinkTarget => {
  const raw = href?.trim() ?? '';
  if (!raw || raw.startsWith('javascript:')) return { kind: 'none' };
  if (raw.startsWith('#')) return { kind: 'anchor' };

  let url: URL;
  try {
    url = new URL(raw, studioOrigin);
  } catch {
    return { kind: 'none' };
  }

  if (url.origin === studioOrigin) return { kind: 'internal', path: trimmedPath(decodeURIComponent(url.pathname)) };
  if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' || url.protocol === 'tel:')
    return { kind: 'external', href: url.href };

  return { kind: 'none' };
};

/**
 * The page a site path opens: a page's declared `route` wins, else `/` is `pages/start` and `/<name>` is
 * `pages/<name>`. Null when no page matches.
 */
export const pageOfPath = <T extends PageEntry>(path: string, pages: readonly T[]): T | null => {
  const wanted = trimmedPath(path);
  const pageList = pages.filter((page) => page.part.startsWith(PAGE_LAYER));
  const routed = pageList.find((page) => page.route && trimmedPath(page.route) === wanted);
  if (routed) return routed;

  const name = wanted === '/' ? START_PAGE : wanted.slice(1);

  return pageList.find((page) => !page.route && page.part === PAGE_LAYER + name) ?? null;
};

/**
 * The part a cell key names: `product:layer/name`, `product:layer:name` or either with a `:suffix`; the
 * longest known part of the product wins.
 */
export const cellPartOf = (key: string, product: string, parts: readonly string[]) => {
  if (!key.startsWith(product + ':')) return null;

  const path = key
    .slice(product.length + 1)
    .replaceAll(':', '/')
    .replace(/\/+$/u, '');

  return (
    [...parts].sort((a, b) => b.length - a.length).find((part) => path === part || path.startsWith(part + '/')) ?? null
  );
};

export const isPagePart = (part: string | null) => !!part?.startsWith(PAGE_LAYER);
