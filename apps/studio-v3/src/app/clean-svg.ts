const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';
const MAX_ENTITY_TEXT = 1_000_000;

const ELEMENTS = new Set(
  [
    'svg g defs symbol use switch a view title desc style',
    'path rect circle ellipse line polyline polygon image text tspan textPath',
    'linearGradient radialGradient stop pattern clipPath mask marker filter',
    'feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap',
    'feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode',
    'feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence',
    'animate animateMotion animateTransform mpath set',
  ].flatMap((names) => names.split(' ')),
);
const PREFIXED = new Set(['xml:space', 'xml:lang', 'xlink:href']);
const NAME = /[^\s=/<>"']+/y;
const PICTURE_DATA = /^\s*data:image\/(?:png|jpe?g|gif|webp)[;,]/iu;
const FONT_DATA = /^\s*data:(?:font\/|application\/(?:x-)?font-)[\w.+-]*[;,]/iu;
const BUILT_IN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const unreadable = () => new Error('SVG is not well-formed');

const isOwnTarget = (target: string) => /^\s*#/u.test(target);

/** CSS with every escape resolved, so no spelling of `url` or `@import` gets past the rules below. */
const plainCssOf = (css: string) => {
  let text = css;
  for (let pass = 0; pass < 5 && text.includes('\\'); pass++)
    text = text.replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n]))/giu, (...[, hex, char = '']: string[]) => {
      const code = hex ? parseInt(hex, 16) : 0;

      return hex ? (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '') : char;
    });

  return text.replaceAll('\\', '').replace(/\/\*[\s\S]*?(?:\*\/|$)/gu, ' ');
};

const cleanCssOf = (css: string) =>
  plainCssOf(css)
    .replace(/@import\b[^;]*(?:;|$)/giu, ' ')
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*(?:\)|$)/giu, (...[, double, single, bare]: string[]) => {
      const target = (double ?? single ?? bare ?? '').trim();

      return isOwnTarget(target) || PICTURE_DATA.test(target) || FONT_DATA.test(target) ? `url("${target}")` : 'none';
    })
    .replace(/(?:image-set|\bimage|\bsrc)\s*\([^;}]*/giu, 'none');

const escapedOf = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const decoderOf = (entities: ReadonlyMap<string, string>) => {
  let added = 0;

  return (text: string) =>
    text.replace(/&([^;&\s]*);?/gu, (_, name: string) => {
      const code = /^#(?:x([0-9a-f]+)|(\d+))$/iu.exec(name);
      const value = code
        ? String.fromCodePoint(Math.min(0x10ffff, code[1] ? parseInt(code[1], 16) : Number(code[2])))
        : (BUILT_IN[name] ?? entities.get(name));
      if (value === undefined) throw unreadable();
      added += value.length;
      if (added > MAX_ENTITY_TEXT) throw unreadable();

      return value;
    });
};

const doctypeEndOf = (source: string, from: number) => {
  const open = source.indexOf('[', from);
  const close = source.indexOf('>', from);
  if (open === -1 || close < open) return close;
  const subset = /\]\s*>/gu;
  subset.lastIndex = open;

  return subset.exec(source) ? subset.lastIndex - 1 : -1;
};

const attributesAt = (source: string, from: number) => {
  const attributes: [string, string][] = [];
  let at = from;
  const skipSpace = () => {
    while (/\s/u.test(source[at] ?? '')) at++;
  };
  for (;;) {
    skipSpace();
    const isClosed = source.startsWith('/>', at);
    if (isClosed || source[at] === '>') return { attributes, isClosed, end: at + (isClosed ? 2 : 1) };
    NAME.lastIndex = at;
    const name = NAME.exec(source)?.[0];
    if (!name) throw unreadable();
    at += name.length;
    skipSpace();
    if (source[at++] !== '=') throw unreadable();
    skipSpace();
    const quote = source[at];
    const close = quote === '"' || quote === "'" ? source.indexOf(quote, at + 1) : -1;
    if (close === -1) throw unreadable();
    attributes.push([name, source.slice(at + 1, close)]);
    at = close + 1;
  }
};

/** The attributes of `element` an SVG may keep: nothing that runs or leaves the file, CSS values cleaned. */
export const cleanAttributesOf = (element: string, attributes: readonly [string, string][]) =>
  attributes.flatMap(([name, value]): [string, string][] => {
    const key = name.toLowerCase();
    if (key.startsWith('on') || key.startsWith('xmlns') || (key.includes(':') && !PREFIXED.has(name))) return [];
    if (key === 'href' || key === 'xlink:href') {
      const isPicture = (element === 'image' || element === 'feImage') && PICTURE_DATA.test(value);

      return isPicture || (element !== 'a' && isOwnTarget(value)) ? [[name, value]] : [];
    }

    return [[name, key === 'style' || /[\\(]/u.test(value) ? cleanCssOf(value) : value]];
  });

const isAnimatedLink = (attributes: readonly [string, string][]) =>
  attributes.some(([name, value]) => name.toLowerCase() === 'attributename' && /href|^\s*on/iu.test(value));

/** The SVG `source` with its drawing, styles and gradients, but without scripts, event attributes and links that leave the file. Throws when it is not well-formed. `rootAttributesOf` may change the attributes of the root. */
export const cleanSvgOf = (
  source: string,
  rootAttributesOf: (attributes: [string, string][]) => [string, string][] = (attributes) => attributes,
) => {
  const entities = new Map<string, string>();
  const decode = decoderOf(entities);
  const out: string[] = [];
  const open: { name: string; isKept: boolean }[] = [];
  let css = '';
  let hasRoot = false;
  let at = 0;
  const addText = (text: string) => {
    const parent = open.at(-1);
    if (!parent) {
      if (text.replace('\uFEFF', '').trim()) throw unreadable();
    } else if (parent.isKept && parent.name === 'style') css += text;
    else if (parent.isKept) out.push(escapedOf(text));
  };
  const endOf = (mark: string) => {
    const end = source.indexOf(mark, at);
    if (end === -1) throw unreadable();

    return end + mark.length;
  };

  while (at < source.length) {
    if (source.startsWith('<!--', at)) at = endOf('-->');
    else if (source.startsWith('<?', at)) at = endOf('?>');
    else if (source.startsWith('<![CDATA[', at)) {
      const end = endOf(']]>');
      addText(source.slice(at + 9, end - 3));
      at = end;
    } else if (source.startsWith('<!DOCTYPE', at)) {
      const end = doctypeEndOf(source, at);
      if (end === -1) throw unreadable();
      for (const [, name = '', double, single] of source
        .slice(at, end)
        .matchAll(/<!ENTITY\s+([\w:.-]+)\s+(?:"([^"]*)"|'([^']*)')\s*>/gu))
        entities.set(name, double ?? single ?? '');
      at = end + 1;
    } else if (source.startsWith('</', at)) {
      const end = endOf('>');
      const last = open.pop();
      if (!last || source.slice(at + 2, end - 1).trim() !== last.name) throw unreadable();
      if (last.isKept) {
        if (last.name === 'style') out.push(escapedOf(cleanCssOf(css)));
        out.push(`</${last.name}>`);
      }
      css = '';
      at = end;
    } else if (source[at] === '<') {
      NAME.lastIndex = at + 1;
      const name = NAME.exec(source)?.[0];
      if (!name) throw unreadable();
      const read = attributesAt(source, at + 1 + name.length);
      const isRoot = !open.length;
      if (isRoot && (hasRoot || name !== 'svg')) throw unreadable();
      hasRoot = true;
      const attributes = read.attributes.map(([key, value]): [string, string] => [key, decode(value)]);
      const parent = open.at(-1);
      const isKept =
        (!parent || (parent.isKept && parent.name !== 'style')) && ELEMENTS.has(name) && !isAnimatedLink(attributes);
      if (isKept) {
        const clean = cleanAttributesOf(name, attributes);
        const written: [string, string][] = isRoot
          ? [['xmlns', SVG_NAMESPACE], ['xmlns:xlink', XLINK_NAMESPACE], ...rootAttributesOf(clean)]
          : clean;
        const text = written.map(([key, value]) => ` ${key}="${escapedOf(value).replaceAll('"', '&quot;')}"`).join('');
        out.push(`<${name}${text}${read.isClosed ? '/' : ''}>`);
      }
      if (!read.isClosed) open.push({ name, isKept });
      at = read.end;
    } else {
      const next = source.indexOf('<', at);
      const end = next === -1 ? source.length : next;
      addText(decode(source.slice(at, end)));
      at = end;
    }
  }
  if (!hasRoot || open.length) throw unreadable();

  return out.join('');
};
