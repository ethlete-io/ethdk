export type LinkTarget =
  { kind: 'external'; href: string } | { kind: 'internal'; path: string } | { kind: 'anchor' } | { kind: 'none' };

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
