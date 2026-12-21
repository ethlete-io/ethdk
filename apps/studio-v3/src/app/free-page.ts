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

const FREE_ROOT = '[data-free-root]';
const FREE_BODY = 'div:where([data-free-body])';
const OWN_ELEMENT = ':where([data-free-el])';
const ROOT_SELECTOR = /(^|[\s>+~(,])(?::root|html(?![\w-]))/giu;
const BODY_SELECTOR = /(^|[\s>+~(,])body(?![\w-])/giu;
const PAGE_SUBJECT = /^(?::root|html|body)(?![\w-])/iu;
const PSEUDO_ELEMENT = /^(?:::|:(?:before|after|first-line|first-letter)(?![\w-]))/iu;
const WIDTH_FEATURE =
  /^\(\s*(?:(?:min-|max-)?(?:width|inline-size)\s*:[^()]*|[^()]*\b(?:width|inline-size)\b[^()]*[<>=][^()]*)\)$/iu;
const SIZE_NAME = /^(?:height|block-size|aspect-ratio)$/iu;
const VIEWPORT_WIDTH = /(?<![\w.])(\d+(?:\.\d+)?|\.\d+)(?:[sld]?vw|[sld]?vi)(?![\w-])/giu;
const MEDIA_UNIT_PX: Readonly<Record<string, number>> = { px: 1, em: 16, rem: 16 };
const CONTAINER = '@container studio-free-page';

type FreePageCssOptions = {
  scope: string | null;
  suffix: string;
  viewport: FreePageViewport;
  devices?: Readonly<Record<string, FreePageViewport>>;
};

const topLevelIndexes = (text: string, at: (char: string, index: number) => boolean) => {
  const found: number[] = [];
  let depth = 0;
  let quote: string | null = null;
  for (let index = 0; index < text.length; index++) {
    const char = text[index] as string;
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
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

const HOST_TARGET = /(^|[\s>+~(,])(?::root|html|body)(?![\w-])((?:[.#[:](?:[^\s>+~,)[]|\[[^\]]*\])*)*)/giu;

const hostSelectorOf = (selector: string) =>
  selector
    .trim()
    .replace(HOST_TARGET, (...[, before, compound]: string[]) => `${before}:host${compound ? `(${compound})` : ''}`)
    .replace(/:host(?:\s*>?\s*:host)+/gu, ':host');

const scopedSelectorOf = (selector: string, scope: string | null) => {
  if (scope === null) return hostSelectorOf(selector);
  const own = ownSubjectOf(selector.trim())
    .replace(ROOT_SELECTOR, (...[, before]: string[]) => `${before}${FREE_ROOT}`)
    .replace(BODY_SELECTOR, (...[, before]: string[]) => `${before}${FREE_BODY}`);

  return `:where(${scope}) ${own}`;
};

const lengthOf = (text: string) => {
  const [, number, unit = 'px'] = /^(-?\d*\.?\d+)([a-z]*)$/iu.exec(text.trim()) ?? [];
  const per = MEDIA_UNIT_PX[unit.toLowerCase()];

  return number === undefined || per === undefined ? null : Number(number) * per;
};

const ratioOf = (text: string) => {
  const [, over, under = '1'] = /^(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+))?$/u.exec(text.trim()) ?? [];

  return over === undefined ? null : Number(over) / Number(under);
};

const holds = ([left, operator, right]: [number, string, number]) =>
  ({ '<': left < right, '<=': left <= right, '>': left > right, '>=': left >= right, '=': left === right })[operator] ??
  false;

const sizeFeatureOf = (feature: string, { width, height }: FreePageViewport): boolean | null => {
  const inner = /^\(\s*([^()]*?)\s*\)$/u.exec(feature)?.[1];
  if (!inner) return null;
  const orientation = /^orientation\s*:\s*(portrait|landscape)$/iu.exec(inner)?.[1];
  if (orientation) return height >= width === (orientation.toLowerCase() === 'portrait');
  const valueOf = (name: string, text: string) => (name.endsWith('aspect-ratio') ? ratioOf(text) : lengthOf(text));
  const actualOf = (name: string) => (name.endsWith('aspect-ratio') ? width / height : height);
  const [, bound = '', name, text = ''] =
    /^(min-|max-)?(height|block-size|aspect-ratio)\s*:\s*(.+)$/iu.exec(inner) ?? [];
  if (name) {
    const value = valueOf(name.toLowerCase(), text);
    if (value === null) return null;

    return holds([actualOf(name.toLowerCase()), { 'min-': '>=', 'max-': '<=' }[bound.toLowerCase()] ?? '=', value]);
  }
  const tokens = inner.split(/\s*(<=|>=|<|>|=)\s*/u);
  const nameAt = tokens.findIndex((token) => SIZE_NAME.test(token));
  if (nameAt < 0 || nameAt % 2 || tokens.length < 3 || tokens.length > 5) return null;
  const size = (tokens[nameAt] as string).toLowerCase();
  const values = tokens.map((token, index) =>
    index === nameAt ? actualOf(size) : index % 2 ? null : valueOf(size, token),
  );
  if (values.some((value, index) => index % 2 === 0 && value === null)) return null;

  return tokens.every(
    (operator, index) => index % 2 === 0 || holds([values[index - 1] as number, operator, values[index + 1] as number]),
  );
};

type QueryPart = { container: string[]; media: string[]; sized: boolean };

const deviceQueryOf = (device: string) => `style(--studio-device: ${device})`;

const frameSizeOf = (feature: string, options: FreePageCssOptions): boolean | string | null => {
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

const queryPartOf = (query: string, options: FreePageCssOptions): QueryPart | false | null => {
  const trimmed = query.trim();
  if (
    /^not\b/iu.test(trimmed) ||
    topLevelIndexes(trimmed, (_, index) => /^\sor\s/iu.test(trimmed.slice(index))).length
  ) {
    return null;
  }
  const rest = trimmed.replace(/^(?:only\s+)?(?:screen|all)(?:\s+and\s+|$)/iu, '').trim();
  const part: QueryPart = { container: [], media: [], sized: false };
  for (const feature of rest ? rest.split(/\s+and\s+/iu).map((text) => text.trim()) : []) {
    if (WIDTH_FEATURE.test(feature)) {
      part.container.push(feature);
      continue;
    }
    const size = frameSizeOf(feature, options);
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

const mediaRuleOf = (params: string, options: FreePageCssOptions): string[][] | null => {
  const parts = topLevelSplit(params, ',').map((query) => queryPartOf(query, options));
  const live = parts.filter((part): part is QueryPart => !!part);
  if (parts.includes(null)) return null;
  if (!live.length) return [['@media not all']];
  if (live.length === parts.length && live.every(({ container, sized }) => !container.length && !sized)) return null;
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

const closingBraceOf = (source: string, open: number) => {
  let depth = 0;
  let quote: string | null = null;
  for (let at = open; at < source.length; at++) {
    const char = source[at];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}' && !--depth) return at;
  }

  return source.length;
};

const scopedRulesOf = (source: string, options: FreePageCssOptions): string => {
  const { scope } = options;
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
        const media = lower === 'media' ? mediaRuleOf(params, options) : null;
        if (media) {
          const close = closingBraceOf(source, at);
          const inner = scopedRulesOf(source.slice(at + 1, close), options);
          out += media
            .map(
              (preludes) => `${preludes.map((open) => `${open} {`).join(' ')}${inner}${'}'.repeat(preludes.length)}\n`,
            )
            .join('');
          at = close;
          from = close + 1;
          continue;
        }
        const grouping = ['media', 'supports', 'container', 'layer', 'scope'].includes(lower);
        if (lower.endsWith('keyframes') && scope !== null) out += `@${name} ${params.trim()}-${options.suffix} {`;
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

  return out;
};

const FRAME_VH = 'var(--studio-vh)';

const FRAME_UNIT = /(?<![\w.])(-?(?:\d+(?:\.\d+)?|\.\d+))(s?vh|dvh|lvh|vmin|vmax)(?![\w-])/giu;

const withFrameHeightOf = (text: string) =>
  text.replace(FRAME_UNIT, (...[, number, unit]: string[]) => {
    const per =
      { vmin: `min(1cqw, ${FRAME_VH})`, vmax: `max(1cqw, ${FRAME_VH})` }[(unit ?? '').toLowerCase()] ?? FRAME_VH;

    return `calc(${number} * ${per})`;
  });

/** A free page's css for the canvas document: every rule scoped under `scope`, a `*` or bare-tag subject on the page's own elements only, or with `scope: null` for an Angular design component: `:root`/`html`/`body` as `:host`, `vh` as `--studio-vh` lengths, size media features as `--studio-device` container style queries over `devices`, no scoping or keyframe renaming, `:root`/`html` on the page root (`[data-free-root]`), `body` on its body (`[data-free-body]`), width media queries on the `studio-free-page` container, height and orientation media features against `viewport`, `vw` as `cqw`, keyframes renamed per `scope`. */
export const freePageCssOf = (css: string, options: FreePageCssOptions) => {
  const source = css
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(VIEWPORT_WIDTH, (...[, number]: string[]) => `${number}cqw`);
  if (options.scope === null) return scopedRulesOf(withFrameHeightOf(source), options);
  const keyframes = [...source.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/giu)].map((match) => match[1] ?? '');
  const out = scopedRulesOf(source, options);
  if (!keyframes.length) return out;
  const { suffix } = options;
  const names = new RegExp(`(?<![\\w-])(${keyframes.join('|')})(?![\\w-])`, 'gu');

  return out.replace(
    /(animation(?:-name)?\s*:)([^;}]*)/giu,
    (...[, property, value]: string[]) => `${property}${(value ?? '').replace(names, `$1-${suffix}`)}`,
  );
};
