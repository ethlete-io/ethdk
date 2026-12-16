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
];

/** The icons the sample site shows outside its cards: the three nav items and the button arrow. */
export const SITE_ICONS = ['bag', 'info', 'mail', 'arrow-right'];

export const ICONS_DIR = new URL('../src/icons/', import.meta.url);

export const iconFileOf = (setId, name) => `${setId}/${name}.svg`;

export const iconLicenseOf = (setId) => `${setId}-LICENSE.txt`;

const ROUND_FILE = /^icons-round-(\d+)\.json$/;
const CARD_COUNT = 3;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const setNamed = (id, where) => {
  const set = ICON_SETS.find((candidate) => candidate.id === id);
  if (!set) throw new Error(`${where} muss eines dieser Iconsets sein: ${ICON_SETS.map((s) => s.id).join(', ')}`);

  return set;
};

const cardIconsOf = (cardIcons) => {
  if (!Array.isArray(cardIcons) || cardIcons.length !== CARD_COUNT) {
    throw new Error(`"cardIcons" braucht genau ${CARD_COUNT} Icons`);
  }

  return cardIcons.map((name, index) => {
    if (!ICON_NAMES.includes(name)) {
      throw new Error(`cardIcons[${index}] muss eines dieser Icons sein: ${ICON_NAMES.join(', ')}`);
    }

    return name;
  });
};

const choiceOf = (choice, index) => {
  const where = `Iconset ${index + 1}`;
  if (!choice || !isText(choice.id)) throw new Error(`${where} braucht "id"`);
  const { id, name, style, licence } = setNamed(choice.set, `${where}.set`);

  return {
    id: choice.id.trim(),
    set: id,
    name,
    style,
    licence,
    why: textOf(choice.why, `${where}.why`),
    recommended: choice.recommended === true,
  };
};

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

  const sets = data.sets.map(choiceOf);
  if (new Set(sets.map((choice) => choice.id)).size !== sets.length) {
    throw new Error('Jedes Iconset braucht eine eigene "id"');
  }
  if (new Set(sets.map((choice) => choice.set)).size !== sets.length) {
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
export const adoptedIconsJsonOf = (round, choice) => ({
  round: round.number,
  id: choice.id,
  set: choice.set,
  name: choice.name,
  style: choice.style,
  licence: choice.licence,
  cardIcons: round.cardIcons,
  icons: ICON_NAMES,
});

/** Parses `foundations/icons/icons.json`, the adopted icon set with its round and card icons. */
export function adoptedIconsOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');
  if (!isText(data.id)) throw new Error('"id" fehlt');
  const { id, name, style, licence } = setNamed(data.set, '"set"');

  return {
    round: data.round,
    id: data.id.trim(),
    set: id,
    name,
    style,
    licence,
    cardIcons: cardIconsOf(data.cardIcons),
    icons: ICON_NAMES,
  };
}

/** The bundled files one adopted set copies into the product: `from` below `src/icons/`, `to` below `assets/icons/`. */
export const iconFilesOf = (setId) => [
  ...ICON_NAMES.map((name) => ({ from: iconFileOf(setId, name), to: `${name}.svg` })),
  { from: iconLicenseOf(setId), to: `LICENSE-${setId}.txt` },
];
