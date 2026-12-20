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

/** The viewport a free page is laid out against in a frame: the frame's width and the nominal screen height of its device. */
export type FreePageViewport = { width: number; height: number };

const VIEWPORT_UNIT = /(?<![\w.])(\d+(?:\.\d+)?|\.\d+)(s?vh|dvh|lvh|vmin|vmax)(?![\w-])/giu;
const STYLE_ATTRIBUTE = /(\sstyle\s*=\s*)(["'])(.*?)\2/giu;

const pxOf = (value: number) => `${Math.round(value * 100) / 100}px`;

const withViewportPxOf = (text: string, { width, height }: FreePageViewport) =>
  text.replace(VIEWPORT_UNIT, (...[, number, unit]: string[]) => {
    const per = { vmin: Math.min(width, height), vmax: Math.max(width, height) }[(unit ?? '').toLowerCase()] ?? height;

    return pxOf((Number(number) * per) / 100);
  });

/** The free page with every viewport-height length (`vh`, `svh`, `dvh`, `lvh`, `vmin`, `vmax`) in its css and `style` attributes turned into px of `viewport`: a content-tall frame would otherwise grow with its own content. */
export const freePageAtViewportOf = ({ html, css }: FreePageFiles, viewport: FreePageViewport): FreePageFiles => ({
  html: html.replace(
    STYLE_ATTRIBUTE,
    (...[, name, quote, value]: string[]) => `${name}${quote}${withViewportPxOf(value ?? '', viewport)}${quote}`,
  ),
  css: withViewportPxOf(css, viewport),
});

const styleTextOf = (text: string) => text.replace(/<\/style/giu, '<\\/style');

/** The whole document a frame shows a free page in: Studio's fonts, the 10px root, the foundations as `:root` variables, the page's css, then its html. */
export const freePageDocumentOf = (
  { html, css }: FreePageFiles,
  { rootStyle, fontFaces }: { rootStyle: Readonly<Record<string, string>>; fontFaces: string },
) => {
  const root = Object.entries(rootStyle)
    .map(([name, value]) => `${name}: ${value};`)
    .join(' ');

  return [
    '<!doctype html><html lang="de"><head><meta charset="utf-8">',
    `<style>${styleTextOf(fontFaces)}</style>`,
    '<style>html { font-size: 62.5%; } body { margin: 0; }</style>',
    `<style>:root { scrollbar-width: none; ${styleTextOf(root)} }</style>`,
    `<style>${styleTextOf(css)}</style>`,
    `</head><body>${html}</body></html>`,
  ].join('');
};
