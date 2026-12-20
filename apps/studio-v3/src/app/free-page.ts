/** The html and css of a free page as its author wrote them; Studio stores both byte for byte. */
export type FreePageFiles = { html: string; css: string };

const ASSETS_DIR = 'assets/';

/** The product-relative path under `assets/` that `ref` (a `src`, `srcset` entry, `poster` or CSS `url()` of a free page) points to, else null. */
export const freeAssetPathOf = (ref: string): string | null => {
  const path = ref
    .trim()
    .replace(/[?#].*$/u, '')
    .replace(/^(?:\.{1,2}\/)+/u, '')
    .replace(/^\/+/u, '');
  if (!path.startsWith(ASSETS_DIR) || path.split('/').some((part) => part === '..' || part === '.')) return null;

  return path;
};

const ATTRIBUTE_REF = /(\s(?:src|poster)\s*=\s*)(["'])(.*?)\2/giu;
const SRCSET = /(\ssrcset\s*=\s*)(["'])(.*?)\2/giu;
const URL_REF = /(url\(\s*)(["']?)(.*?)\2(\s*\))/giu;

const srcsetRefsOf = (value: string) =>
  value
    .split(',')
    .map((entry) => entry.trim().split(/\s+/u)[0] ?? '')
    .filter(Boolean);

const refsOf = (text: string, markup: boolean) => [
  ...(markup ? [...text.matchAll(ATTRIBUTE_REF)].map((match) => match[3] ?? '') : []),
  ...(markup ? [...text.matchAll(SRCSET)].flatMap((match) => srcsetRefsOf(match[3] ?? '')) : []),
  ...[...text.matchAll(URL_REF)].map((match) => match[3] ?? ''),
];

/** Every product asset path a free page refers to, each once in first-use order. */
export const freeAssetPathsOf = ({ html, css }: FreePageFiles): string[] => [
  ...new Set(
    [...refsOf(html, true), ...refsOf(css, false)].flatMap((ref) => {
      const path = freeAssetPathOf(ref);

      return path ? [path] : [];
    }),
  ),
];

const swapped = (ref: string, urls: Readonly<Record<string, string>>) => {
  const path = freeAssetPathOf(ref);

  return (path && urls[path]) || ref;
};

const withUrlsOf = (text: string, { urls, markup }: { urls: Readonly<Record<string, string>>; markup: boolean }) => {
  const css = text.replace(
    URL_REF,
    (...[, open, quote, ref, close]: string[]) => `${open}${quote}${swapped(ref ?? '', urls)}${quote}${close}`,
  );
  if (!markup) return css;

  return css
    .replace(ATTRIBUTE_REF, (...[, name, quote, ref]: string[]) => `${name}${quote}${swapped(ref ?? '', urls)}${quote}`)
    .replace(
      SRCSET,
      (...[, name, quote, value]: string[]) =>
        `${name}${quote}${(value ?? '')
          .split(',')
          .map((entry) => entry.replace(/\S+/u, (ref) => swapped(ref, urls)))
          .join(',')}${quote}`,
    );
};

/** The free page as the canvas renders it: every asset path found in `urls` (`freeAssetPathOf` keys) replaced by its `data:` URL. Studio never stores this result. */
export const freePageWithAssetUrlsOf = (
  { html, css }: FreePageFiles,
  urls: Readonly<Record<string, string>>,
): FreePageFiles => ({ html: withUrlsOf(html, { urls, markup: true }), css: withUrlsOf(css, { urls, markup: false }) });
