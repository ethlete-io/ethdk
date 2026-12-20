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

const FREE_ROOT = '[data-free-root]';
const FREE_BODY = 'div:where([data-free-body])';
const ROOT_SELECTOR = /(^|[\s>+~(,])(?::root|html(?![\w-]))/giu;
const BODY_SELECTOR = /(^|[\s>+~(,])body(?![\w-])/giu;
const WIDTH_FEATURE =
  /^\(\s*(?:(?:min-|max-)?(?:width|inline-size)\s*:[^()]*|[^()]*\b(?:width|inline-size)\b[^()]*[<>=][^()]*)\)$/iu;
const VIEWPORT_WIDTH = /(?<![\w.])(\d+(?:\.\d+)?|\.\d+)(?:[sld]?vw|[sld]?vi)(?![\w-])/giu;

const topLevelSplit = (text: string, separator: string) => {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === separator && depth === 0) {
      parts.push(text.slice(from, at));
      from = at + 1;
    }
  }

  return [...parts, text.slice(from)];
};

const scopedSelectorOf = (selector: string, scope: string) => {
  const own = selector
    .trim()
    .replace(ROOT_SELECTOR, (...[, before]: string[]) => `${before}${FREE_ROOT}`)
    .replace(BODY_SELECTOR, (...[, before]: string[]) => `${before}${FREE_BODY}`);

  return `:where(${scope}) ${own}`;
};

const containerQueryOf = (params: string) => {
  const queries = topLevelSplit(params, ',').map((query) =>
    query
      .trim()
      .replace(/^(?:only\s+)?(?:screen|all)\s+and\s+/iu, '')
      .trim(),
  );
  const features = queries.map((query) => query.split(/\s+and\s+/iu).map((feature) => feature.trim()));
  if (!features.every((list) => list.every((feature) => WIDTH_FEATURE.test(feature)))) return null;
  if (features.length === 1) return features[0]?.join(' and ') ?? null;

  return features.map((list) => `(${list.join(' and ')})`).join(' or ');
};

/** A free page's css for the canvas document: every rule scoped under `scope`, `:root`/`html` on the page root (`[data-free-root]`), `body` on its body (`[data-free-body]`), width media queries on the `studio-free-page` container, `vw` as `cqw`, keyframes renamed per `scope`. */
export const freePageCssOf = (css: string, { scope, suffix }: { scope: string; suffix: string }) => {
  const source = css
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(VIEWPORT_WIDTH, (...[, number]: string[]) => `${number}cqw`);
  const keyframes = [...source.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/giu)].map((match) => match[1] ?? '');
  let out = '';
  let from = 0;
  const kinds: ('rules' | 'block')[] = [];
  let quote: string | null = null;
  for (let at = 0; at < source.length; at++) {
    const char = source[at] as string;
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === ';' && !kinds.includes('block')) {
      const statement = source.slice(from, at).trim();
      if (statement && !/^@(?:import|charset|namespace)\b/iu.test(statement)) out += `${statement};\n`;
      from = at + 1;
    } else if (char === '{') {
      const prelude = source.slice(from, at).trim();
      const inRules = !kinds.includes('block');
      if (!inRules) out += source.slice(from, at + 1);
      else if (prelude.startsWith('@')) {
        const [, name = '', params = ''] = /^@([\w-]+)\s*([\s\S]*)$/u.exec(prelude) ?? [];
        const lower = name.toLowerCase();
        const container = lower === 'media' ? containerQueryOf(params) : null;
        const grouping = ['media', 'supports', 'container', 'layer', 'scope'].includes(lower);
        if (lower.endsWith('keyframes')) out += `@${name} ${params.trim()}-${suffix} {`;
        else if (container) out += `@container studio-free-page ${container} {`;
        else out += `${prelude} {`;
        kinds.push(grouping ? 'rules' : 'block');
        from = at + 1;
        continue;
      } else {
        out += `${topLevelSplit(prelude, ',')
          .map((selector) => scopedSelectorOf(selector, scope))
          .join(', ')} {`;
      }
      kinds.push('block');
      from = at + 1;
    } else if (char === '}') {
      const body = source.slice(from, at);
      out += kinds.at(-1) === 'block' ? body : '';
      kinds.pop();
      out += !kinds.includes('block') ? '}\n' : '}';
      from = at + 1;
    }
  }
  if (!keyframes.length) return out;
  const names = new RegExp(`(?<![\\w-])(${keyframes.join('|')})(?![\\w-])`, 'gu');

  return out.replace(
    /(animation(?:-name)?\s*:)([^;}]*)/giu,
    (...[, property, value]: string[]) => `${property}${(value ?? '').replace(names, `$1-${suffix}`)}`,
  );
};
