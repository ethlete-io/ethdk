/** The html and css of a free page as its author wrote them; Studio stores both byte for byte. */
export type FreePageFiles = { html: string; css: string };

const ASSETS_DIR = 'assets/';

/** The product-relative path under `assets/` that `ref` (a `src` or CSS `url()` of a free page) points to, else null. */
export const freeAssetPathOf = (ref: string): string | null => {
  const path = ref
    .trim()
    .replace(/[?#].*$/u, '')
    .replace(/^(?:\.{1,2}\/)+/u, '')
    .replace(/^\/+/u, '');
  if (!path.startsWith(ASSETS_DIR) || path.split('/').some((part) => part === '..' || part === '.')) return null;

  return path;
};

const URL_REF = /(url\(\s*)(["']?)(.*?)\2(\s*\))/giu;

/** Every product asset path a css of a free page refers to, each once in first-use order. */
export const cssAssetPathsOf = (css: string): string[] => [
  ...new Set(
    [...css.matchAll(URL_REF)].flatMap((match) => {
      const path = freeAssetPathOf(match[3] ?? '');

      return path ? [path] : [];
    }),
  ),
];

const swapped = (ref: string, urls: Readonly<Record<string, string>>) => {
  const path = freeAssetPathOf(ref);
  const url = path && urls[path];

  return url ? `${url}${/#.*$/u.exec(ref)?.[0] ?? ''}` : ref;
};

/** `css` with every product asset path found in `urls` (`freeAssetPathOf` keys) replaced by its url. Studio never stores this result. */
export const cssWithAssetUrlsOf = (css: string, urls: Readonly<Record<string, string>>): string =>
  css.replace(
    URL_REF,
    (...[, open, quote, ref, close]: string[]) => `${open}${quote}${swapped(ref ?? '', urls)}${quote}${close}`,
  );

/** The viewport of a frame: its width and the nominal screen height of its device. */
export type FreePageViewport = { width: number; height: number };

const SKIPPED = String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:\\[\s\S]|[^)'"\s\\])*\s*\)`;
const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`;
const MEDIA_PRELUDE = String.raw`@media[^{;]*`;
const SELECTOR_PRELUDE = String.raw`(?!\s*@)(?:${SKIPPED}|\\[\s\S]|(?!url\()[^{};"'\\])*\{`;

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

const pxOf = (value: number) => `${Math.round(value * 100) / 100}px`;

const OWN_ELEMENT = ':where([data-free-el])';
const WRITTEN_ELEMENT = ':where([data-free-el], [data-sdk])';
const PAGE_SUBJECT = /^(?::root|:host|html|body)(?![\w(-])/iu;
const HOST_WITH = ':host(';
const SELECTOR_LIST = /^:(?:host|is|where)\(/iu;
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
  /** A subject without class or id narrowed as for a free page's stylesheet: a named element to the tags the page writes, `*` to those the SDK does not style. */
  ownElements?: boolean;
  devices: Readonly<Record<string, FreePageViewport>>;
  /** The browser's default font size in px, which media-query `rem` and `em` resolve against. */
  mediaFontPx?: number;
};

type CssContext = FreePageCssOptions & { mediaFontPx: number };

const LITERAL_START = /["'\\]/u;

const literalEndOf = (text: string, open: number) => {
  if (text[open] === '\\') return open + 1;
  const quote = text[open];
  let at = open + 1;
  while (at < text.length && text[at] !== quote) at += text[at] === '\\' ? 2 : 1;

  return Math.min(at, text.length);
};

const withoutCommentsOf = (css: string) => {
  let out = '';
  let from = 0;
  for (let at = 0; at < css.length; at++) {
    const char = css[at] as string;
    if (LITERAL_START.test(char)) at = literalEndOf(css, at);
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
    if (LITERAL_START.test(char)) {
      index = literalEndOf(text, index);
      continue;
    }
    if (depth === 0 && at(char, index)) found.push(index);
    if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
  }

  return found;
};

const topLevelSplit = (text: string, separator: string) => {
  const cuts = topLevelIndexes(text, (char) => char === separator);

  return [...cuts, text.length].map((cut, index) => text.slice(index ? (cuts[index - 1] ?? 0) + 1 : 0, cut));
};

const subjectStartOf = (selector: string) =>
  (topLevelIndexes(selector, (char) => /[\s>+~]/u.test(char)).at(-1) ?? -1) + 1;

/** Whether the compound selector `subject` names the elements it means by tag, class, id or attribute, unlike `*` or `:not(p)`. */
export const namesElements = (subject: string): boolean => {
  if (/^[^*:]/u.test(subject) || topLevelIndexes(subject, (char) => '.#['.includes(char)).length) return true;

  return topLevelIndexes(subject, (char) => char === ':').some((at) => {
    const [open] = SELECTOR_LIST.exec(subject.slice(at)) ?? [];
    if (!open) return false;
    const inner = subject.slice(at + open.length);
    const list = inner.slice(0, topLevelIndexes(inner, (char) => char === ')')[0]);

    return topLevelSplit(list, ',').every((one) => namesElements(one.trim().slice(subjectStartOf(one.trim()))));
  });
};

const ownSubjectOf = (selector: string) => {
  const start = subjectStartOf(selector);
  const subject = selector.slice(start);
  const written = subject.startsWith(HOST_WITH)
    ? subject.slice(HOST_WITH.length, compoundEndOf(subject, HOST_WITH.length))
    : subject;
  if (PAGE_SUBJECT.test(subject) || topLevelIndexes(written, (char) => char === '.' || char === '#').length)
    return selector;
  const pseudo = topLevelIndexes(subject, (char, index) => char === ':' && PSEUDO_ELEMENT.test(subject.slice(index)));
  const at = start + (pseudo[0] ?? subject.length);

  return `${selector.slice(0, at)}${namesElements(subject) ? WRITTEN_ELEMENT : OWN_ELEMENT}${selector.slice(at)}`;
};

const HOST_TARGET = /(^|[\s>+~(,])(?::root|html|body)(?![\w-])/giu;

const compoundEndOf = (selector: string, from: number) => {
  let depth = 0;
  for (let at = from; at < selector.length; at++) {
    const char = selector[at] as string;
    if (LITERAL_START.test(char)) at = literalEndOf(selector, at);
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

const scopedSelectorOf = (selector: string, { ownElements }: CssContext) =>
  hostSelectorOf(ownElements ? ownSubjectOf(selector.trim()) : selector);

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
  const holding = Object.entries(options.devices).map(([device, size]): [string, boolean | null] => [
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
    const char = text[at] as string;
    if (LITERAL_START.test(char)) at = literalEndOf(text, at);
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

const mediaHoldsAt = (
  params: string,
  { size, options }: { size: FreePageViewport; options: CssContext },
): boolean | null => {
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
  const results = Object.values(options.devices).map((size) => mediaHoldsAt(params, { size, options }));
  if (results.includes(null)) return null;

  return results.every(Boolean) ? true : results.some(Boolean) ? null : false;
};

const devicesHoldingOf = (params: string, options: CssContext): string[] | null => {
  const holding: string[] = [];
  for (const [device, size] of Object.entries(options.devices)) {
    const result = mediaHoldsAt(params, { size, options });
    if (result === null) return null;
    if (result) holding.push(device);
  }

  return holding;
};

const closingBraceOf = (source: string, open: number) => {
  let depth = 0;
  for (let at = open; at < source.length; at++) {
    const char = source[at] as string;
    if (LITERAL_START.test(char)) at = literalEndOf(source, at);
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
    if (LITERAL_START.test(char)) at = literalEndOf(body, at);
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
  let out = '';
  let from = 0;
  const kinds: ('rules' | 'block')[] = [];
  for (let at = 0; at < source.length; at++) {
    const char = source[at] as string;
    if (LITERAL_START.test(char)) at = literalEndOf(source, at);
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
        out += `${prelude} {`;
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

const frameWidthRulesOf = ({ devices }: FreePageCssOptions) =>
  Object.entries(devices)
    .map(([device, { width }]) => {
      const rule = `:host, [data-design-host] { --studio-vw: var(--studio-screen-vw, ${pxOf(width / 100)}) }`;

      return `${CONTAINER} ${deviceQueryOf(device)} { ${rule} }\n`;
    })
    .join('');

/** A design stylesheet's css for the canvas frame: `:root`/`html`/`body` as `:host`, `vh`/`vw` as `--studio-vh`/`--studio-vw` lengths, width media queries on the `studio-free-page` container, other size media features as `--studio-device` style queries over `devices`. */
export const freePageCssOf = (css: string, given: FreePageCssOptions) => {
  const options: CssContext = { ...given, mediaFontPx: given.mediaFontPx ?? DEFAULT_FONT_PX };
  const out = scopedRulesOf(withFrameLengthsOf(withoutCommentsOf(css)), options);
  if (!out.includes(FRAME_VW)) return out;
  const head = LEADING_STATEMENTS.exec(out)?.[0] ?? '';

  return `${head}${frameWidthRulesOf(options)}${out.slice(head.length)}`;
};
