import fontverter from 'fontverter';
import * as hb from 'harfbuzzjs';
import { readFile } from 'node:fs/promises';
import { FONTS, FONTS_DIR, fontFileOf, fontNamed } from './fonts.mjs';
import { cleanAttributesOf } from '../src/app/clean-svg.ts';
import { repliesOf } from './replies.mjs';

const ROUND_FILE = /^logo-round-(\d+)\.json$/;
const ID = /^[a-z0-9-]+$/;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const ANCHORS = new Set(['start', 'middle', 'end']);

/** The weight of a `<text>` that names none. */
const TEXT_WEIGHT = 700;

/** The largest logo SVG the agent may write, in bytes. */
export const LOGO_MAX_BYTES = 20_000;

const ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'title',
]);
const TEXT_LAYOUT = ['x', 'y', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor'];
/** Attributes that place or shape letters; turning text into outlines reads only those in `TEXT_LAYOUT`. */
const LETTER_ATTRIBUTE =
  /^(?:(?:font|letter|word)-|(?:font|dx|dy|rotate|textLength|lengthAdjust|writing-mode|direction|dominant-baseline|alignment-baseline|baseline-shift|text-anchor|text-decoration|white-space)$)/i;
const REFUSED_ATTRIBUTE = /^(?:style|(?:.+:)?href)$/i;
const NUMERIC = new Set(['x', 'y', 'font-size', 'font-weight', 'letter-spacing']);
const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (text) =>
  text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, name) =>
    name[0] === '#'
      ? String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1)))
      : ENTITIES[name.toLowerCase()],
  );
const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function treeOf(source) {
  const root = { name: '#root', attributes: [], children: [] };
  const stack = [root];
  let at = source.startsWith('<?xml') ? source.indexOf('?>') + 2 : 0;
  while (at < source.length) {
    if (source.startsWith('<!--', at)) {
      const end = source.indexOf('-->', at);
      if (end === -1) throw new Error('Kommentar ohne Ende');
      at = end + 3;
      continue;
    }
    if (source[at] === '<') {
      TAG.lastIndex = at;
      const match = TAG.exec(source);
      if (!match) throw new Error(`unlesbarer Tag an Stelle ${at}: nur einfache SVG-Elemente sind erlaubt`);
      at = TAG.lastIndex;
      const [, closing, name, attributeText, selfClosing] = match;
      if (closing) {
        if (stack.at(-1).name !== name) throw new Error(`</${name}> schließt kein offenes <${name}>`);
        stack.pop();
        continue;
      }
      if (!ELEMENTS.has(name)) throw new Error(`<${name}> ist nicht erlaubt`);
      const attributes = [...attributeText.matchAll(ATTRIBUTE)].map(([, key, a, b]) => [key, decode(a ?? b)]);
      const node = { name, attributes, children: [] };
      stack.at(-1).children.push(node);
      if (!selfClosing) stack.push(node);
      continue;
    }
    const end = source.indexOf('<', at) === -1 ? source.length : source.indexOf('<', at);
    const text = source.slice(at, end);
    const parent = stack.at(-1);
    if (parent.name === 'text' || parent.name === 'title') parent.children.push({ text: decode(text) });
    else if (text.trim()) throw new Error(`Text außerhalb von <text> oder <title>: „${text.trim().slice(0, 20)}“`);
    at = end;
  }
  if (stack.length !== 1) throw new Error(`<${stack.at(-1).name}> wird nicht geschlossen`);
  if (root.children.length !== 1 || root.children[0].name !== 'svg')
    throw new Error('braucht genau ein <svg> als Wurzel');

  return root.children[0];
}

const attributeOf = (node, key) => node.attributes.find(([name]) => name === key)?.[1] ?? null;

function checkNode(node, inside) {
  if (node.name === 'svg' && inside) throw new Error('<svg> darf nicht verschachtelt sein');
  const keys = new Set();
  for (const [key, value] of node.attributes) {
    if (keys.has(key)) throw new Error(`<${node.name}> hat das Attribut "${key}" zweimal`);
    keys.add(key);
    if (key === 'xmlns' && node.name === 'svg') continue;
    if (/url\(|javascript:|data:/i.test(value)) throw new Error(`"${key}" darf keinen Verweis enthalten`);
    const isUnread = LETTER_ATTRIBUTE.test(key) && !(node.name === 'text' && TEXT_LAYOUT.includes(key));
    const [kept] = cleanAttributesOf(node.name, [[key, value]]);
    if (isUnread || REFUSED_ATTRIBUTE.test(key) || kept?.[1] !== value) {
      throw new Error(`<${node.name}> darf kein Attribut "${key}" haben`);
    }
    if ((key === 'fill' || key === 'stroke') && value !== 'none' && !HEX.test(value)) {
      throw new Error(`"${key}=${value}" muss none oder eine Farbe wie #1a2b3c sein`);
    }
    if (node.name === 'text' && NUMERIC.has(key) && !Number.isFinite(Number(value))) {
      throw new Error(`<text> "${key}" muss eine Zahl ohne Einheit sein`);
    }
    if (key === 'text-anchor' && !ANCHORS.has(value)) {
      throw new Error(`"text-anchor=${value}" muss start, middle oder end sein`);
    }
  }
  if (node.name === 'text') {
    if (node.children.some((child) => !('text' in child))) throw new Error('<text> darf nur Text enthalten');
    if (
      !node.children
        .map((child) => child.text)
        .join('')
        .trim()
    )
      throw new Error('<text> ist leer');
  }
  for (const child of node.children) if (!('text' in child)) checkNode(child, true);
}

function viewBoxOf(svg) {
  const numbers = (attributeOf(svg, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (numbers.length !== 4 || !numbers.every(Number.isFinite) || numbers[2] <= 0 || numbers[3] <= 0) {
    throw new Error('<svg> braucht eine viewBox aus vier Zahlen mit positiver Breite und Höhe');
  }

  return numbers;
}

const fonts = new Map();

/** The shaping font of one bundled family, loaded once per process. */
function shapingFontOf(family) {
  const font = fontNamed(family);
  if (!font) return Promise.reject(new Error(`Schrift ${family} ist nicht in Studio`));
  if (!fonts.has(family)) {
    fonts.set(
      family,
      readFile(new URL(fontFileOf(font), FONTS_DIR))
        .then((data) => fontverter.convert(data, 'sfnt'))
        .then((data) => ({ font, face: new hb.Face(new hb.Blob(data)) })),
    );
  }

  return fonts.get(family);
}

const round2 = (value) => Math.round(value * 100) / 100;

function outlineOf(node, { face, font }) {
  const size = Number(attributeOf(node, 'font-size') ?? 16);
  const weight = Math.min(
    font.weights[1],
    Math.max(font.weights[0], Number(attributeOf(node, 'font-weight') ?? TEXT_WEIGHT)),
  );
  const spacing = Number(attributeOf(node, 'letter-spacing') ?? 0);
  const x = Number(attributeOf(node, 'x') ?? 0);
  const y = Number(attributeOf(node, 'y') ?? 0);
  const scale = size / face.upem;
  const shaping = new hb.Font(face);
  shaping.setVariations([new hb.Variation('wght', weight)]);
  const buffer = new hb.Buffer();
  buffer.addText(
    node.children
      .map((child) => child.text)
      .join('')
      .trim(),
  );
  buffer.guessSegmentProperties();
  hb.shape(shaping, buffer);
  const positions = buffer.getGlyphPositions();
  const glyphs = buffer.getGlyphInfos().map((info, index) => ({ id: info.codepoint, position: positions[index] }));
  const width = glyphs.reduce((sum, glyph) => sum + glyph.position.xAdvance * scale, 0) + spacing * (glyphs.length - 1);
  const anchor = attributeOf(node, 'text-anchor');
  let pen = x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0);
  const parts = [];
  for (const { id, position } of glyphs) {
    let isX = true;
    const left = pen + position.xOffset * scale;
    const top = y - position.yOffset * scale;
    parts.push(
      shaping.glyphToPath(id).replace(/-?\d*\.?\d+(?:e-?\d+)?/gi, (number) => {
        const value = isX ? left + Number(number) * scale : top - Number(number) * scale;
        isX = !isX;
        return String(round2(value));
      }),
    );
    pen += position.xAdvance * scale + spacing;
  }
  const kept = node.attributes.filter(([key]) => !TEXT_LAYOUT.includes(key) && key !== 'xml:space');

  return { name: 'path', attributes: [...kept, ['d', parts.join('')]], children: [] };
}

function outlined(node, shapings) {
  if (node.name === 'text') return outlineOf(node, shapings.get(familyOf(node)));

  return {
    ...node,
    children: node.children.map((child) => ('text' in child ? child : outlined(child, shapings))),
  };
}

const serialize = (node) => {
  if ('text' in node) return escape(node.text);
  const attributes = node.attributes.map(([key, value]) => ` ${key}="${escape(value)}"`).join('');

  return node.children.length
    ? `<${node.name}${attributes}>${node.children.map(serialize).join('')}</${node.name}>`
    : `<${node.name}${attributes}/>`;
};

const familyOf = (text) =>
  (attributeOf(text, 'font-family') ?? '')
    .split(',')[0]
    .trim()
    .replace(/^["']|["']$/g, '');

/**
 * Checks one agent-drawn logo SVG and returns it self-contained: only plain shapes and text, hex colours, a
 * viewBox, every `<text>` in a Studio font turned into outlines.
 */
export async function logoSvgOf(source) {
  if (Buffer.byteLength(source) > LOGO_MAX_BYTES) throw new Error(`ist größer als ${LOGO_MAX_BYTES / 1000} kB`);
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA\[/i.test(source)) throw new Error('DOCTYPE, ENTITY und CDATA sind nicht erlaubt');
  const svg = treeOf(source);
  viewBoxOf(svg);
  checkNode(svg, false);
  const texts = [];
  const collect = (node) => {
    if (node.name === 'text') texts.push(node);
    for (const child of node.children) if (!('text' in child)) collect(child);
  };
  collect(svg);
  const families = [...new Set(texts.map(familyOf))];
  const unknown = families.find((family) => !fontNamed(family));
  if (unknown !== undefined) {
    throw new Error(
      `<text> font-family="${unknown}" muss eine dieser Schriften sein: ${FONTS.map((f) => f.family).join(', ')}`,
    );
  }
  const shapings = new Map(
    await Promise.all(families.map((family) => shapingFontOf(family).then((shaping) => [family, shaping]))),
  );
  const attributes = [['xmlns', 'http://www.w3.org/2000/svg'], ...svg.attributes.filter(([key]) => key !== 'xmlns')];

  return serialize(outlined({ ...svg, attributes }, shapings));
}

/** The round number of a `start/logo-round-<n>.json` file name, or null for any other file. */
export function logoRoundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** The drawings a logo may carry beside the main one. */
export const LOGO_DRAWINGS = ['small', 'inverse'];

const suffixOf = (drawing) => (drawing ? `-${drawing}` : '');

/** The file below `assets/` of one drawing of the adopted logo; without `drawing` the main one. */
export const logoAssetOf = (drawing) => `logo${suffixOf(drawing)}.svg`;

/** The file below `assets/` that keeps the picture an own logo was uploaded as, for the agent to look at. */
export const LOGO_ORIGINAL = 'logo-original.png';

/** The id of the logo the person uploaded. */
export const OWN_LOGO_ID = 'eigenes-logo';

/** The SVG file one logo of a round is drawn in, below `start/`; without `drawing` the main one. */
export const logoFileOf = (number, id, drawing) => `logo-round-${number}-${id}${suffixOf(drawing)}.svg`;

const textOf = (value, where) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where} fehlt`);

  return value.trim();
};

const colorsOf = (colors, where) =>
  Object.fromEntries(
    ['primary', 'background', 'text'].map((key) => {
      if (!/^#[0-9a-f]{6}$/i.test(colors?.[key]))
        throw new Error(`${where}.colors.${key} muss eine Farbe wie #1a2b3c sein`);

      return [key, colors[key]];
    }),
  );

/** Parses one `start/logo-round-<n>.json`, the first round of two to four logos, a later one of one to four, with one recommendation among several; one that Studio cut to its drawn logos (`cutOff`) may have fewer and none. */
export function logoRoundOf(text, number) {
  const data = JSON.parse(text);
  const min = number > 1 || data?.cutOff ? 1 : 2;
  if (!data || !Array.isArray(data.logos) || data.logos.length < min || data.logos.length > 4) {
    throw new Error(`"logos" braucht ${min === 1 ? 'ein' : 'zwei'} bis vier Logos`);
  }
  const logos = data.logos.map((logo, index) => {
    const where = `Logo ${index + 1}`;
    if (!logo || typeof logo.id !== 'string' || !ID.test(logo.id))
      throw new Error(`${where} braucht eine "id" aus a-z, 0-9, -`);

    return {
      id: logo.id,
      name: textOf(logo.name, `${where}.name`),
      why: textOf(logo.why, `${where}.why`),
      recommended: logo.recommended === true,
      colors: colorsOf(logo.colors, where),
    };
  });
  if (new Set(logos.map((logo) => logo.id)).size !== logos.length)
    throw new Error('Jedes Logo braucht eine eigene "id"');
  if (!data.cutOff && logos.length > 1 && logos.filter((logo) => logo.recommended).length !== 1)
    throw new Error('Genau ein Logo braucht "recommended": true');

  return {
    number,
    note: typeof data.note === 'string' ? data.note.trim() : '',
    logos,
    replies: repliesOf(data.replies),
  };
}

/** Parses `foundations/logo/logo.json`, the adopted logo with its round and asset file. */
export function adoptedLogoOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');
  if (typeof data.id !== 'string' || !ID.test(data.id)) throw new Error('"id" fehlt');
  if (data.file !== logoAssetOf()) throw new Error('"file" muss logo.svg sein');
  const drawings = LOGO_DRAWINGS.filter((drawing) => data[drawing] !== undefined).map((drawing) => {
    if (data[drawing] !== logoAssetOf(drawing)) throw new Error(`"${drawing}" muss ${logoAssetOf(drawing)} sein`);

    return [drawing, data[drawing]];
  });

  return {
    ...(data.own === true ? { own: true } : {}),
    ...(data.original === LOGO_ORIGINAL ? { original: LOGO_ORIGINAL } : {}),
    round: data.round,
    id: data.id,
    name: textOf(data.name, '"name"'),
    why: data.why ?? '',
    colors: colorsOf(data.colors, 'Logo'),
    file: data.file,
    ...Object.fromEntries(drawings),
  };
}

/** The `foundations/logo/logo.json` content for one adopted logo; `drawings` are the further ones it has, in `assets/`. */
export const adoptedLogoJsonOf = (round, logo, drawings = []) => ({
  round: round.number,
  ...logo,
  file: logoAssetOf(),
  ...Object.fromEntries(drawings.map((drawing) => [drawing, logoAssetOf(drawing)])),
});
