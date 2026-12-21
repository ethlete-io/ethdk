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
  const url = path && urls[path];

  return url ? `${url}${/#.*$/u.exec(ref)?.[0] ?? ''}` : ref;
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

const SKIPPED = String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:\\[\s\S]|[^)'"\s\\])*\s*\)`;
const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
const MEDIA_PRELUDE = String.raw`@media[^{;]*`;
const SELECTOR_PRELUDE = String.raw`(?!\s*@)(?:${SKIPPED}|(?!url\()[^{};"'])*\{`;

const ESCAPED_IDENT = String.raw`(?:[\w-]|\\(?:[0-9a-f]{1,6}[ \t\n\r\f]?|[^0-9a-f\n\r\f]))+`;

const unescapedOf = (ident: string) =>
  ident.replace(
    /\\(?:([0-9a-f]{1,6})[ \t\n\r\f]?|([^0-9a-f\n\r\f]))/giu,
    (...[, hex, char]: (string | undefined)[]) => {
      const code = hex === undefined ? undefined : Number.parseInt(hex, 16);

      return code === undefined ? (char ?? '') : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
    },
  );

const withLengthsOf = (
  text: string,
  { units, inMedia, replace }: { units: string; inMedia: boolean; replace: (number: string, unit: string) => string },
) =>
  text.replace(
    new RegExp(
      `${inMedia ? '' : `${MEDIA_PRELUDE}|`}${SELECTOR_PRELUDE}|${SKIPPED}|(?<![\\w.-])(${NUMBER})(${ESCAPED_IDENT})`,
      'giu',
    ),
    (...[match, number, ident]: (string | undefined)[]) => {
      const unit = unescapedOf(ident ?? '');

      return number === undefined || !new RegExp(`^(?:${units})$`, 'iu').test(unit)
        ? (match ?? '')
        : replace(number, unit);
    },
  );

const STYLE_ATTRIBUTE = /(\sstyle\s*=\s*)(["'])(.*?)\2/giu;

const pxOf = (value: number) => `${Math.round(value * 100) / 100}px`;

const withViewportPxOf = (text: string, { width, height }: FreePageViewport) =>
  withLengthsOf(text, {
    units: 's?vh|dvh|lvh|vmin|vmax',
    inMedia: true,
    replace: (number, unit) => {
      const per = { vmin: Math.min(width, height), vmax: Math.max(width, height) }[unit.toLowerCase()] ?? height;

      return pxOf((Number(number) * per) / 100);
    },
  });

/** The free page with every viewport-height length (`vh`, `svh`, `dvh`, `lvh`, `vmin`, `vmax`) in its css and `style` attributes turned into px of `viewport`: a content-tall frame would otherwise grow with its own content. */
export const freePageAtViewportOf = ({ html, css }: FreePageFiles, viewport: FreePageViewport): FreePageFiles => ({
  html: html.replace(
    STYLE_ATTRIBUTE,
    (...[, name, quote, value]: string[]) => `${name}${quote}${withViewportPxOf(value ?? '', viewport)}${quote}`,
  ),
  css: withViewportPxOf(css, viewport),
});

const FREE_ROOT = '[data-free-root]';
const FREE_BODY = 'div:where([data-free-body])';
const OWN_ELEMENT = ':where([data-free-el])';
const ROOT_SELECTOR = /(^|[\s>+~(,])(?::root|html(?![\w-]))/giu;
const BODY_SELECTOR = /(^|[\s>+~(,])body(?![\w-])/giu;
const PAGE_SUBJECT = /^(?::root|html|body)(?![\w-])/iu;
const PSEUDO_ELEMENT = /^(?:::|:(?:before|after|first-line|first-letter)(?![\w-]))/iu;
const WIDTH_FEATURE =
  /^\(\s*(?:(?:min-|max-)?(?:width|inline-size)\s*:[^()]*|[^()]*\b(?:width|inline-size)\b[^()]*[<>=][^()]*)\)$/iu;
const SIZE_NAME = /^(?:width|inline-size|height|block-size|aspect-ratio)$/iu;
const WIDTH_NAME = /^(?:width|inline-size)$/iu;
const VIEWPORT_UNIT = /\d(?:[sld]?v[whib]|vmin|vmax)(?![\w-])/iu;
const DEFAULT_FONT_PX = 16;
const REMOTE_IMPORT = /^@import\s+(?:url\(\s*)?["']?(?:https?:)?\/\//iu;
const LAYER_OR_KEYFRAMES = /@(?:-\w+-)?keyframes|@layer/iu;
const CONTAINER = '@container studio-free-page';

type FreePageCssOptions = {
  scope: string | null;
  /** With `scope: null`: a `*` or bare-tag subject narrowed to the page's own elements, as for a free page's stylesheet. */
  ownElements?: boolean;
  suffix: string;
  viewport: FreePageViewport;
  devices?: Readonly<Record<string, FreePageViewport>>;
  /** The browser's default font size in px, which media-query `rem` and `em` resolve against. Defaults to the canvas browser's own, else 16. */
  mediaFontPx?: number;
};

type CssContext = FreePageCssOptions & { mediaFontPx: number };

type ProbeElement = { style: { cssText: string }; remove: () => void };
type ProbeDom = {
  document?: { body?: { append: (probe: ProbeElement) => void }; createElement: (tag: string) => ProbeElement };
  getComputedStyle?: (probe: ProbeElement) => { fontSize: string };
};

/* eslint-disable ethlete/no-direct-dom-manipulation -- a pure css module with no injection context; only a throwaway probe measures the browser default font size */
const browserFontPx = () => {
  const { document, getComputedStyle } = globalThis as unknown as ProbeDom;
  if (!document?.body || !getComputedStyle) return DEFAULT_FONT_PX;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;font-size:medium';
  document.body.append(probe);
  const px = Number.parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();

  return px > 0 ? px : DEFAULT_FONT_PX;
};
/* eslint-enable ethlete/no-direct-dom-manipulation */

const stringEndOf = (text: string, open: number) => {
  const quote = text[open];
  let at = open + 1;
  while (at < text.length && text[at] !== quote) at += text[at] === '\\' ? 2 : 1;

  return Math.min(at, text.length);
};

const withoutCommentsOf = (css: string) => {
  let out = '';
  let from = 0;
  for (let at = 0; at < css.length; at++) {
    const char = css[at];
    if (char === '"' || char === "'") at = stringEndOf(css, at);
    else if (char === '/' && css[at + 1] === '*') {
      const end = css.indexOf('*/', at + 2);
      out += css.slice(from, at);
      at = end < 0 ? css.length : end + 1;
      from = at + 1;
    }
  }

  return out + css.slice(from);
};

const topLevelIndexes = (text: string, at: (char: string, index: number) => boolean) => {
  const found: number[] = [];
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index] as string;
    if (char === '"' || char === "'") index = stringEndOf(text, index);
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (depth === 0 && at(char, index)) found.push(index);
  }

  return found;
};

const topLevelSplit = (text: string, separator: string) => {
  const cuts = topLevelIndexes(text, (char) => char === separator);

  return [...cuts, text.length].map((cut, index) => text.slice(index ? (cuts[index - 1] ?? 0) + 1 : 0, cut));
};

const ownSubjectOf = (selector: string) => {
  const start = (topLevelIndexes(selector, (char) => /[\s>+~]/u.test(char)).at(-1) ?? -1) + 1;
  const subject = selector.slice(start);
  if (PAGE_SUBJECT.test(subject) || topLevelIndexes(subject, (char) => '.#['.includes(char)).length) return selector;
  const pseudo = topLevelIndexes(subject, (char, index) => char === ':' && PSEUDO_ELEMENT.test(subject.slice(index)));
  const at = start + (pseudo[0] ?? subject.length);

  return `${selector.slice(0, at)}${OWN_ELEMENT}${selector.slice(at)}`;
};

const HOST_TARGET = /(^|[\s>+~(,])(?::root|html|body)(?![\w-])/giu;

const compoundEndOf = (selector: string, from: number) => {
  let depth = 0;
  for (let at = from; at < selector.length; at++) {
    const char = selector[at] as string;
    if (char === '"' || char === "'") at = stringEndOf(selector, at);
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') {
      if (!depth) return at;
      depth--;
    } else if (!depth && /[\s>+~,]/u.test(char)) return at;
  }

  return selector.length;
};

const hostSelectorOf = (selector: string) => {
  const text = selector.trim();
  let out = '';
  let last = 0;
  for (const match of text.matchAll(HOST_TARGET)) {
    const start = match.index + match[0].length;
    if (start < last) continue;
    const end = compoundEndOf(text, start);
    const compound = text.slice(start, end);
    out += `${text.slice(last, match.index)}${match[1]}:host${compound ? `(${compound})` : ''}`;
    last = end;
  }

  return `${out}${text.slice(last)}`.replace(/:host(?:\s*>?\s*:host)+/gu, ':host');
};

const scopedSelectorOf = (selector: string, { scope, ownElements }: CssContext) => {
  if (scope === null) return hostSelectorOf(ownElements ? ownSubjectOf(selector.trim()) : selector);
  const own = ownSubjectOf(selector.trim())
    .replace(ROOT_SELECTOR, (...[, before]: string[]) => `${before}${FREE_ROOT}`)
    .replace(BODY_SELECTOR, (...[, before]: string[]) => `${before}${FREE_BODY}`);

  return `:where(${scope}) ${own}`;
};

const mediaUnitPxOf = (unit: string, { width, height }: FreePageViewport) => {
  const lower = unit.toLowerCase();
  if (/^[sld]?v[wi]$/u.test(lower)) return width / 100;
  if (/^[sld]?v[hb]$/u.test(lower)) return height / 100;
  if (lower === 'vmin') return Math.min(width, height) / 100;
  if (lower === 'vmax') return Math.max(width, height) / 100;

  return lower === 'px' ? 1 : undefined;
};

const lengthOf = (text: string, size: FreePageViewport) => {
  const [, number, unit = 'px'] = /^(-?\d*\.?\d+)([a-z]*)$/iu.exec(text.trim()) ?? [];
  const per = mediaUnitPxOf(unit, size);

  return number === undefined || per === undefined ? null : Number(number) * per;
};

const mediaLengthsInPxOf = (feature: string, { mediaFontPx }: CssContext) =>
  withLengthsOf(feature, { units: 'rem|em', inMedia: true, replace: (number) => pxOf(Number(number) * mediaFontPx) });

const ratioOf = (text: string) => {
  const [, over, under = '1'] = /^(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+))?$/u.exec(text.trim()) ?? [];

  return over === undefined ? null : Number(over) / Number(under);
};

const holds = ([left, operator, right]: [number, string, number]) =>
  ({ '<': left < right, '<=': left <= right, '>': left > right, '>=': left >= right, '=': left === right })[operator] ??
  false;

const sizeFeatureOf = (feature: string, size: FreePageViewport): boolean | null => {
  const { width, height } = size;
  const inner = /^\(\s*([^()]*?)\s*\)$/u.exec(feature)?.[1];
  if (!inner) return null;
  const orientation = /^orientation\s*:\s*(portrait|landscape)$/iu.exec(inner)?.[1];
  if (orientation) return height >= width === (orientation.toLowerCase() === 'portrait');
  const valueOf = (name: string, text: string) =>
    name.endsWith('aspect-ratio') ? ratioOf(text) : lengthOf(text, size);
  const actualOf = (name: string) =>
    name.endsWith('aspect-ratio') ? width / height : WIDTH_NAME.test(name) ? width : height;
  const [, bound = '', name, text = ''] =
    /^(min-|max-)?(width|inline-size|height|block-size|aspect-ratio)\s*:\s*(.+)$/iu.exec(inner) ?? [];
  if (name) {
    const value = valueOf(name.toLowerCase(), text);
    if (value === null) return null;

    return holds([actualOf(name.toLowerCase()), { 'min-': '>=', 'max-': '<=' }[bound.toLowerCase()] ?? '=', value]);
  }
  const tokens = inner.split(/\s*(<=|>=|<|>|=)\s*/u);
  const nameAt = tokens.findIndex((token) => SIZE_NAME.test(token));
  if (nameAt < 0 || nameAt % 2 || tokens.length < 3 || tokens.length > 5) return null;
  const sizeName = (tokens[nameAt] as string).toLowerCase();
  const values = tokens.map((token, index) =>
    index === nameAt ? actualOf(sizeName) : index % 2 ? null : valueOf(sizeName, token),
  );
  if (values.some((value, index) => index % 2 === 0 && value === null)) return null;

  return tokens.every(
    (operator, index) => index % 2 === 0 || holds([values[index - 1] as number, operator, values[index + 1] as number]),
  );
};

type QueryPart = { container: string[]; media: string[]; sized: boolean };

const deviceQueryOf = (device: string) => `style(--studio-device: ${device})`;

const frameSizeOf = (feature: string, options: CssContext): boolean | string | null => {
  const { viewport, devices } = options;
  if (!devices) return sizeFeatureOf(feature, viewport);
  const holding = Object.entries(devices).map(([device, size]): [string, boolean | null] => [
    device,
    sizeFeatureOf(feature, size),
  ]);
  if (holding.some(([, holds]) => holds === null)) return null;
  const only = holding.filter(([, holds]) => holds);
  if (only.length === holding.length) return true;

  return only.length === 1 ? deviceQueryOf(only[0]?.[0] ?? '') : only.length ? null : false;
};

const featuresOf = (query: string) => {
  const rest = query.replace(/^(?:only\s+)?(?:screen|all)(?:\s+and\s+|$)/iu, '').trim();
  const cuts = topLevelIndexes(rest, (_, index) => /^\sand\s/iu.test(rest.slice(index)));

  return rest
    ? [...cuts, rest.length].map((cut, index) => rest.slice(index ? (cuts[index - 1] ?? 0) + 5 : 0, cut).trim())
    : [];
};

const CONDITION_GROUP = /^\(\s*(?:\(|not\b)/iu;

const ungroupedOf = (query: string): string => {
  const text = query.trim();
  if (!text.startsWith('(') || !CONDITION_GROUP.test(text)) return text;
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '"' || char === "'") at = stringEndOf(text, at);
    else if (char === '(') depth++;
    else if (char === ')' && !--depth) return at === text.length - 1 ? ungroupedOf(text.slice(1, -1)) : text;
  }

  return text;
};

const queriesOf = (params: string): string[] | null => {
  const queries: string[] = [];
  for (const query of topLevelSplit(params, ',').map(ungroupedOf)) {
    const cuts = topLevelIndexes(query, (_, index) => /^\sor\s/iu.test(query.slice(index)));
    if (cuts.length && /^\s*not\b/iu.test(query)) return null;
    queries.push(
      ...[...cuts, query.length].map((cut, index) => query.slice(index ? (cuts[index - 1] ?? 0) + 4 : 0, cut)),
    );
  }

  return queries;
};

const negatedOf = (part: QueryPart | false | null): QueryPart[] | false | null => {
  if (part === null) return null;
  if (part === false) return [{ container: [], media: [], sized: true }];
  const alternatives: QueryPart[] = [];
  if (part.container.length) {
    alternatives.push({ container: [`not (${part.container.join(' and ')})`], media: [], sized: false });
  }
  if (part.media.length)
    alternatives.push({ container: [], media: [`not (${part.media.join(' and ')})`], sized: false });

  return alternatives.length ? alternatives : false;
};

const queryPartOf = (query: string, options: CssContext): QueryPart | QueryPart[] | false | null => {
  const trimmed = query.trim();
  if (/^not\b/iu.test(trimmed)) {
    const inner = queryPartOf(trimmed.replace(/^not\s*/iu, ''), options);

    return Array.isArray(inner) ? null : negatedOf(inner);
  }
  const part: QueryPart = { container: [], media: [], sized: false };
  for (const feature of featuresOf(trimmed)) {
    const px = mediaLengthsInPxOf(feature, options);
    if (WIDTH_FEATURE.test(feature) && !VIEWPORT_UNIT.test(feature)) {
      part.container.push(px);
      continue;
    }
    const size = frameSizeOf(px, options);
    if (size === false) return false;
    if (size === null) part.media.push(feature);
    else if (typeof size === 'string') part.container.push(size);
    else part.sized = true;
  }

  return part;
};

const containerOf = (parts: readonly QueryPart[]) =>
  parts.length === 1
    ? (parts[0]?.container.join(' and ') ?? '')
    : parts.map(({ container }) => `(${container.join(' and ')})`).join(' or ');

const mediaRuleOf = (params: string, options: CssContext): string[][] | null => {
  const queries = queriesOf(params);
  if (!queries) return null;
  const parts = queries.map((query) => queryPartOf(query, options));
  const live = parts.flat().filter((part): part is QueryPart => !!part);
  if (parts.includes(null)) return null;
  if (!live.length) return [['@media not all']];
  if (!parts.includes(false) && live.every(({ container, sized }) => !container.length && !sized)) return null;
  if (live.some(({ container, media }) => !container.length && !media.length)) return [['@media all']];
  if (live.every(({ media }) => !media.length)) return [[`${CONTAINER} ${containerOf(live)}`]];
  if (live.every(({ container }) => !container.length)) {
    return [[`@media ${live.map(({ media }) => media.join(' and ')).join(', ')}`]];
  }

  return live.map(({ container, media }) => [
    ...(container.length ? [`${CONTAINER} ${container.join(' and ')}`] : []),
    ...(media.length ? [`@media ${media.join(' and ')}`] : []),
  ]);
};

const mediaHoldsAt = (params: string, options: CssContext): boolean | null => {
  const size = options.viewport;
  const queries = queriesOf(params);
  if (!queries) return null;
  const results = queries.map((query) => {
    const negated = /^\s*not\b/iu.test(query);
    const features = featuresOf(negated ? query.replace(/^\s*not\s*/iu, '') : query).map((feature) =>
      sizeFeatureOf(mediaLengthsInPxOf(feature, options), size),
    );

    return features.includes(null) ? null : features.every(Boolean) !== negated;
  });

  return results.includes(null) ? null : results.some(Boolean);
};

const mediaHoldsFor = (params: string, options: CssContext) => {
  const { viewport, devices } = options;
  const results = (devices ? Object.values(devices) : [viewport]).map((size) =>
    mediaHoldsAt(params, { ...options, viewport: size }),
  );
  if (results.includes(null)) return null;

  return results.every(Boolean) ? true : results.some(Boolean) ? null : false;
};

const devicesHoldingOf = (params: string, options: CssContext): string[] | null => {
  const { devices } = options;
  if (!devices) return null;
  const holding: string[] = [];
  for (const [device, size] of Object.entries(devices)) {
    const result = mediaHoldsAt(params, { ...options, viewport: size });
    if (result === null) return null;
    if (result) holding.push(device);
  }

  return holding;
};

const closingBraceOf = (source: string, open: number) => {
  let depth = 0;
  for (let at = open; at < source.length; at++) {
    const char = source[at];
    if (char === '"' || char === "'") at = stringEndOf(source, at);
    else if (char === '{') depth++;
    else if (char === '}' && !--depth) return at;
  }

  return source.length;
};

const wrappedIn = (preludes: readonly string[][], inner: string) =>
  preludes
    .map((opens) => `${opens.map((open) => `${open} {`).join(' ')}${inner}${'}'.repeat(opens.length)}\n`)
    .join('');

const nestedMediaOf = (body: string, options: CssContext): string => {
  let out = '';
  let from = 0;
  for (let at = 0; at < body.length; at++) {
    const char = body[at] as string;
    if (char === '"' || char === "'") at = stringEndOf(body, at);
    else if (char === '{') {
      const found = NESTED_MEDIA.exec(body.slice(from, at));
      const media = found ? mediaRuleOf((found[2] ?? '').trim(), options) : null;
      if (!found || !media) continue;
      const close = closingBraceOf(body, at);
      out += body.slice(from, from + found.index + (found[1] ?? '').length);
      out += wrappedIn(media, nestedMediaOf(body.slice(at + 1, close), options));
      at = close;
      from = close + 1;
    } else if (char === ';' || char === '}') {
      out += body.slice(from, at + 1);
      from = at + 1;
    }
  }

  return `${out}${body.slice(from)}`;
};

const NESTED_MEDIA = /(^|[;}\s])@media\s*([^;{}]*)$/iu;

const scopedRulesOf = (source: string, options: CssContext): string => {
  const { scope } = options;
  let out = '';
  let from = 0;
  const kinds: ('rules' | 'block')[] = [];
  for (let at = 0; at < source.length; at++) {
    const char = source[at] as string;
    if (char === '"' || char === "'") at = stringEndOf(source, at);
    else if (char === ';' && !kinds.includes('block')) {
      const statement = source.slice(from, at).trim();
      if (statement && (REMOTE_IMPORT.test(statement) || !/^@(?:import|charset|namespace)\b/iu.test(statement))) {
        out += `${statement};\n`;
      }
      from = at + 1;
    } else if (char === '{') {
      const prelude = source.slice(from, at).trim();
      const inRules = !kinds.includes('block');
      const nested = inRules ? null : NESTED_MEDIA.exec(source.slice(from, at));
      const [, name = '', params = ''] = (inRules ? /^@([\w-]+)\s*([\s\S]*)$/u.exec(prelude) : null) ?? [];
      const lower = name.toLowerCase();
      const mediaParams = nested ? (nested[2] ?? '').trim() : lower === 'media' ? params : null;
      const media = mediaParams === null ? null : mediaRuleOf(mediaParams, options);
      if (media && mediaParams !== null) {
        const close = closingBraceOf(source, at);
        const body = source.slice(at + 1, close);
        const inner = inRules ? scopedRulesOf(body, options) : nestedMediaOf(body, options);
        const hoisted = inRules && LAYER_OR_KEYFRAMES.test(body) ? mediaHoldsFor(mediaParams, options) : undefined;
        if (nested) out += source.slice(from, from + nested.index + (nested[1] ?? '').length);
        if (hoisted === undefined) out += wrappedIn(media, inner);
        else if (hoisted) out += inner;
        else if (hoisted === null) {
          const holding = devicesHoldingOf(mediaParams, options);
          out += wrappedIn(
            holding ? holding.map((device) => [`${CONTAINER} ${deviceQueryOf(device)}`]) : [[`@media ${mediaParams}`]],
            inner,
          );
        }
        at = close;
        from = close + 1;
        continue;
      }
      if (!inRules) out += source.slice(from, at + 1);
      else if (prelude.startsWith('@')) {
        const grouping = ['media', 'supports', 'container', 'layer', 'scope'].includes(lower);
        if (lower.endsWith('keyframes') && scope !== null) out += `@${name} ${params.trim()}-${options.suffix} {`;
        else out += `${prelude} {`;
        kinds.push(grouping ? 'rules' : 'block');
        from = at + 1;
        continue;
      } else {
        out += `${topLevelSplit(prelude, ',')
          .map((selector) => scopedSelectorOf(selector, options))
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

  return out;
};

const LEADING_STATEMENTS = /^(?:@(?:import|charset|layer)\b[^;{}]*;\s*)+/iu;

const FRAME_VH = 'var(--studio-vh)';
const FRAME_VW = 'var(--studio-vw)';

/** `text` with `vw`/`vi` and `vh`/`vmin`/`vmax` lengths as multiples of the frame's `--studio-vw` and `--studio-vh`. */
export const withFrameLengthsOf = (text: string) =>
  withLengthsOf(
    withLengthsOf(text, {
      units: '[sld]?vw|[sld]?vi',
      inMedia: false,
      replace: (number) => `calc(${number} * ${FRAME_VW})`,
    }),
    {
      units: 's?vh|dvh|lvh|vmin|vmax',
      inMedia: false,
      replace: (number, unit) => {
        const per =
          { vmin: `min(${FRAME_VW}, ${FRAME_VH})`, vmax: `max(${FRAME_VW}, ${FRAME_VH})` }[unit.toLowerCase()] ??
          FRAME_VH;

        return `calc(${number} * ${per})`;
      },
    },
  );

const frameWidthRulesOf = ({ devices, viewport }: FreePageCssOptions) =>
  Object.entries(devices ?? { frame: viewport })
    .map(([device, { width }]) => {
      const rule = `:host, [data-design-host] { --studio-vw: ${pxOf(width / 100)} }`;

      return devices ? `${CONTAINER} ${deviceQueryOf(device)} { ${rule} }\n` : `${rule}\n`;
    })
    .join('');

/** A free page's css for the canvas document: every rule scoped under `scope`, a `*` or bare-tag subject on the page's own elements only, or with `scope: null` for an Angular design component: `:root`/`html`/`body` as `:host`, `vh`/`vw` as `--studio-vh`/`--studio-vw` lengths, size media features as `--studio-device` container style queries over `devices`, no scoping or keyframe renaming, `:root`/`html` on the page root (`[data-free-root]`), `body` on its body (`[data-free-body]`), width media queries on the `studio-free-page` container, height and orientation media features against `viewport`, `vw` as `cqw`, keyframes renamed per `scope`. */
export const freePageCssOf = (css: string, given: FreePageCssOptions) => {
  const options: CssContext = { ...given, mediaFontPx: given.mediaFontPx ?? browserFontPx() };
  const source = withoutCommentsOf(css);
  if (options.scope === null) {
    const out = scopedRulesOf(withFrameLengthsOf(source), options);

    if (!out.includes(FRAME_VW)) return out;
    const head = LEADING_STATEMENTS.exec(out)?.[0] ?? '';

    return `${head}${frameWidthRulesOf(options)}${out.slice(head.length)}`;
  }
  const keyframes = [...source.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/giu)].map((match) => match[1] ?? '');
  const out = scopedRulesOf(
    withLengthsOf(source, {
      units: '[sld]?vw|[sld]?vi',
      inMedia: false,
      replace: (number) => `${number}cqw`,
    }),
    options,
  );
  if (!keyframes.length) return out;
  const { suffix } = options;
  const names = new RegExp(`(?<![\\w-])(${keyframes.join('|')})(?![\\w-])`, 'gu');

  return out.replace(
    /(animation(?:-name)?\s*:)([^;}]*)/giu,
    (...[, property, value]: string[]) => `${property}${(value ?? '').replace(names, `$1-${suffix}`)}`,
  );
};
