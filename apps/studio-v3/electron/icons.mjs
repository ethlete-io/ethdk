import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { repliesOf } from './replies.mjs';

/** The icon sets Studio bundles in `src/icons/<id>/`, each with its licence text in `src/icons/<id>-LICENSE.txt`. */
export const ICON_SETS = [
  { id: 'lucide', name: 'Lucide', style: 'Kontur 2 px, runde Enden', licence: 'ISC' },
  { id: 'phosphor-light', name: 'Phosphor Light', style: 'feine Kontur', licence: 'MIT' },
  { id: 'phosphor-bold', name: 'Phosphor Bold', style: 'kräftige Kontur', licence: 'MIT' },
  { id: 'phosphor-fill', name: 'Phosphor Fill', style: 'gefüllt, weich', licence: 'MIT' },
  { id: 'material-sharp', name: 'Material Symbols Sharp', style: 'Kontur, eckig', licence: 'Apache-2.0' },
  {
    id: 'material-rounded-fill',
    name: 'Material Symbols Rounded gefüllt',
    style: 'gefüllt, rund',
    licence: 'Apache-2.0',
  },
];

/** The icons every bundled set holds, by their Studio name. */
export const ICON_NAMES = [
  'arrow-right',
  'bag',
  'info',
  'mail',
  'check',
  'heart',
  'star',
  'leaf',
  'shield',
  'sparkle',
  'clock',
  'map-pin',
  'user',
  'phone',
  'home',
  'smile',
  'play',
  'calendar',
  'image',
  'search',
  'menu',
  'close',
  'chevron-left',
  'chevron-right',
  'bookmark',
  'plus',
];

/** The `set` of an icon set the agent draws itself; its SVGs sit in `start/icons-round-<n>/<id>/<name>.svg`. */
export const DRAWN_SET = 'drawn';

/** The `iconSvgs` key of an adopted drawn set; an adopted shipped set shares its set's key. */
export const ADOPTED_SVGS = 'adopted';

const ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DRAWN_MAX_BYTES = 8000;
const PAINT_ATTRIBUTE = /\s(fill|stroke|color|stop-color)\s*=\s*(["'])(.*?)\2/giu;
const FORBIDDEN_MARKUP = [
  [
    /<(?:style|script|image|foreignObject|a|use|filter|pattern|mask|linearGradient|radialGradient)[\s>/]/iu,
    'darf nur Formen enthalten, keine Bilder, Verweise, Verläufe oder Stile',
  ],
  [/\sstyle\s*=/iu, 'darf kein style-Attribut haben'],
  [/\son[a-z]+\s*=/iu, 'darf keine Event-Attribute haben'],
  [/(?:href|url\()/iu, 'darf nichts verlinken'],
];

export const ICONS_DIR = new URL('../src/icons/', import.meta.url);

export const iconFileOf = (setId, name) => `${setId}/${name}.svg`;

const iconLicenseOf = (setId) => `${setId}-LICENSE.txt`;

const ROUND_FILE = /^icons-round-(\d+)\.json$/;
const CARD_COUNT = 3;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const setNamed = (id, where) => {
  const set = ICON_SETS.find((candidate) => candidate.id === id);
  if (!set)
    throw new Error(
      `${where} muss "${DRAWN_SET}" oder eines dieser Iconsets sein: ${ICON_SETS.map((s) => s.id).join(', ')}`,
    );

  return set;
};

const cardIconsOf = (cardIcons, known = ICON_NAMES) => {
  if (!Array.isArray(cardIcons) || cardIcons.length !== CARD_COUNT) {
    throw new Error(`"cardIcons" braucht genau ${CARD_COUNT} Icons`);
  }

  return cardIcons.map((name, index) => {
    if (!known.includes(name)) {
      throw new Error(`cardIcons[${index}] muss eines dieser Icons sein: ${known.join(', ')}`);
    }

    return name;
  });
};

const drawnChoiceOf = (choice, where) => ({
  set: DRAWN_SET,
  name: textOf(choice.name, `${where}.name`),
  style: textOf(choice.style, `${where}.style`),
  licence: 'eigene',
});

const choiceOf = (number) => (choice, index) => {
  const where = `Iconset ${index + 1}`;
  if (!choice || !isText(choice.id) || !ICON_NAME.test(choice.id.trim())) {
    throw new Error(`${where} braucht "id" aus a-z, 0-9 und -`);
  }
  const id = choice.id.trim();
  const { set, name, style, licence } =
    choice.set === DRAWN_SET ? drawnChoiceOf(choice, where) : setNamed(choice.set, `${where}.set`);

  return {
    id,
    set: set ?? choice.set,
    svgKey: choice.set === DRAWN_SET ? drawnSvgKeyOf(number, id) : choice.set,
    name,
    style,
    licence,
    why: textOf(choice.why, `${where}.why`),
    recommended: choice.recommended === true,
  };
};

/** The `iconSvgs` key of a drawn set of a round. */
const drawnSvgKeyOf = (number, id) => `${DRAWN_SET}:${number}:${id}`;

/** The product-relative folder of the SVGs of a drawn set of a round. */
export const drawnFolderOf = (number, id) => `start/icons-round-${number}/${id}`;

/** Why a drawn icon SVG is refused, or null: one `<svg>` with a `viewBox`, shapes only, painted only with `currentColor` or `none`. */
export function drawnIconErrorOf(svg) {
  if (typeof svg !== 'string' || !/^\s*<svg[\s>]/iu.test(svg) || !/<\/svg>\s*$/iu.test(svg)) {
    return 'ist kein einzelnes <svg>';
  }
  if (Buffer.byteLength(svg) > DRAWN_MAX_BYTES) return `ist größer als ${DRAWN_MAX_BYTES / 1000} kB`;
  if (!/^\s*<svg[^>]*\sviewBox\s*=\s*["'][^"']+["']/iu.test(svg)) return 'braucht ein viewBox auf <svg>';
  for (const [pattern, reason] of FORBIDDEN_MARKUP) if (pattern.test(svg)) return reason;
  for (const match of svg.matchAll(PAINT_ATTRIBUTE)) {
    const value = match[3].trim();
    if (value !== 'none' && value !== 'currentColor') {
      return `malt mit ${match[1]}="${value}": Farbe nur über currentColor (oder none), die Seite färbt das Icon`;
    }
  }
  if (!/<(?:path|rect|circle|ellipse|line|polyline|polygon)[\s>/]/iu.test(svg)) return 'zeichnet keine Form';

  return null;
}

const errorText = (file, reason) => `${file} ${reason}`;

/** The round number of a `start/icons-round-<n>.json` file name, or null for any other file. */
export function iconsRoundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Parses one `start/icons-round-<n>.json`, a round of two to four bundled icon sets and the three card icons. */
export function iconRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.sets) || data.sets.length < 2 || data.sets.length > 4) {
    throw new Error('"sets" braucht zwei bis vier Iconsets');
  }

  const sets = data.sets.map(choiceOf(number));
  if (new Set(sets.map((choice) => choice.id)).size !== sets.length) {
    throw new Error('Jedes Iconset braucht eine eigene "id"');
  }
  if (new Set(sets.map((choice) => choice.svgKey)).size !== sets.length) {
    throw new Error('Jedes Iconset darf nur einmal vorkommen');
  }
  if (sets.filter((choice) => choice.recommended).length !== 1) {
    throw new Error('Genau ein Iconset braucht "recommended": true');
  }

  return {
    number,
    note: isText(data.note) ? data.note.trim() : '',
    cardIcons: cardIconsOf(data.cardIcons),
    sets,
    replies: repliesOf(data.replies),
  };
}

/** The `foundations/icons/icons.json` content for one adopted set of a round. */
export const adoptedIconsJsonOf = (round, choice, icons = ICON_NAMES) => ({
  round: round.number,
  id: choice.id,
  set: choice.set,
  name: choice.name,
  style: choice.style,
  licence: choice.licence,
  cardIcons: round.cardIcons,
  icons,
});

const ownSetOf = (data) =>
  data.set === DRAWN_SET
    ? { set: DRAWN_SET, name: textOf(data.name, '"name"'), style: textOf(data.style, '"style"'), licence: 'eigene' }
    : setNamed(data.set, '"set"');

/** Parses `foundations/icons/icons.json`, the adopted icon set with its round and card icons. */
export function adoptedIconsOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');
  if (!isText(data.id)) throw new Error('"id" fehlt');
  const { set, id, name, style, licence } = ownSetOf(data);
  const icons = Array.isArray(data.icons)
    ? data.icons.filter((name) => typeof name === 'string' && ICON_NAME.test(name))
    : ICON_NAMES;

  return {
    round: data.round,
    id: data.id.trim(),
    set: set ?? id,
    svgKey: set === DRAWN_SET ? ADOPTED_SVGS : id,
    name,
    style,
    licence,
    cardIcons: cardIconsOf(data.cardIcons, [...new Set([...ICON_NAMES, ...icons])]),
    icons,
  };
}

/** The bundled files one adopted set copies into the product: `from` below `src/icons/`, `to` below `assets/icons/`. */
export const iconFilesOf = (setId) => [
  ...ICON_NAMES.map((name) => ({ from: iconFileOf(setId, name), to: `${name}.svg` })),
  { from: iconLicenseOf(setId), to: `LICENSE-${setId}.txt` },
];

const listPlaceOf = (file) => {
  const place = ICON_NAMES.indexOf(file.slice(0, -'.svg'.length));

  return place < 0 ? ICON_NAMES.length : place;
};

const svgFilesIn = (dir) =>
  readdir(dir)
    .then((files) =>
      files.filter((file) => file.endsWith('.svg')).sort((a, b) => listPlaceOf(a) - listPlaceOf(b) || (a < b ? -1 : 1)),
    )
    .catch(() => []);

/**
 * The SVG text of every icon the canvas shows, by `svgKey` and icon name, in `ICON_NAMES` order: all of them for each
 * library set of a round, every valid file of a drawn set, and every valid file of the adopted set in `assets/icons/`
 * (the copied set plus the icons a layout variant drew). A drawn file that breaks the drawing rules is left out with an
 * error.
 */
export async function iconSvgsOf(folder, iconRounds, adopted, errors = []) {
  const svgs = {};
  const readValid = async (dir, label, key, names = null) => {
    svgs[key] ??= {};
    for (const file of await svgFilesIn(join(folder, dir))) {
      const name = file.slice(0, -'.svg'.length);
      if (!ICON_NAME.test(name) || (names && !names.includes(name))) continue;
      const svg = await readFile(join(folder, dir, file), 'utf8').catch(() => null);
      const reason = drawnIconErrorOf(svg);
      if (reason) errors.push(errorText(`${label}/${file}`, reason));
      else svgs[key][name] = svg;
    }
  };
  for (const round of iconRounds) {
    for (const choice of round.sets) {
      if (choice.set === DRAWN_SET) {
        const dir = drawnFolderOf(round.number, choice.id);
        await readValid(dir, dir, choice.svgKey);
        const missing = ICON_NAMES.filter((name) => !svgs[choice.svgKey][name]);
        if (missing.length) errors.push(`${dir}/ fehlt: ${missing.map((name) => `${name}.svg`).join(', ')}`);
        continue;
      }
      svgs[choice.svgKey] ??= {};
      for (const name of ICON_NAMES) {
        svgs[choice.svgKey][name] ??= await readFile(new URL(iconFileOf(choice.set, name), ICONS_DIR), 'utf8');
      }
    }
  }
  if (adopted) await readValid('assets/icons', 'assets/icons', adopted.svgKey);

  return svgs;
}
