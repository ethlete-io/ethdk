import { adoptedPaletteOf } from './colors.mjs';
import { fontNamed, FONTS } from './fonts.mjs';
import { adoptedIconsOf, DRAWN_SET } from './icons.mjs';
import { repliesOf } from './replies.mjs';
import { adoptedScaleOf } from './spacing.mjs';
import { adoptedPairingOf } from './typography.mjs';

const ROUND_FILE = /^round-(\d+)\.json$/;
const HEX = /^#[0-9a-f]{6}$/i;
const FOLDER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const colourOf = (value, where) => {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error(`${where} muss eine Farbe wie #1a2b3c sein`);

  return value.toLowerCase();
};

const fontOf = (value, where) => {
  if (!fontNamed(value)) throw new Error(`${where} muss ${FONTS.map(({ family }) => family).join(', ')} sein`);

  return value;
};

const headOf = (direction, where) => {
  if (!direction || !isText(direction.id)) throw new Error(`${where} braucht "id"`);

  return {
    id: direction.id.trim(),
    name: textOf(direction.name, `${where}.name`),
    why: textOf(direction.why, `${where}.why`),
    recommended: direction.recommended === true,
  };
};

const directionOf = (direction, index) => {
  const where = `Richtung ${index + 1}`;
  const head = headOf(direction, where);
  const radius = direction.radius;
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < 0) {
    throw new Error(`${where}.radius muss eine Zahl ab 0 sein`);
  }

  return {
    ...head,
    colors: {
      primary: colourOf(direction.colors?.primary, `${where}.colors.primary`),
      background: colourOf(direction.colors?.background, `${where}.colors.background`),
      text: colourOf(direction.colors?.text, `${where}.colors.text`),
    },
    fonts: {
      heading: fontOf(direction.fonts?.heading, `${where}.fonts.heading`),
      body: fontOf(direction.fonts?.body, `${where}.fonts.body`),
    },
    radius: Math.round(radius),
    sample: { brand: textOf(direction.sample?.brand, `${where}.sample.brand`) },
  };
};

/** The `round` of a foundation file whose values came with a direction, not from a round of its own. */
export const DIRECTION_ROUND = 0;

const partOf = (where, read, data) => {
  try {
    const part = read(JSON.stringify({ ...data, round: DIRECTION_ROUND }));
    delete part.round;

    return part;
  } catch (error) {
    throw new Error(`${where}: ${error.message}`, { cause: error });
  }
};

const foundationsOf = (foundations, head, where) => {
  if (!foundations) throw new Error(`${where} fehlt`);
  const { colors, typography, spacing, icons } = foundations;
  const set = partOf(`${where}.icons`, adoptedIconsOf, { ...icons, id: head.id });
  if (set.set === DRAWN_SET && !FOLDER_NAME.test(head.id))
    throw new Error(`${where}.icons braucht eine Richtung mit einer "id" aus a-z, 0-9 und -`);

  return {
    farben: partOf(`${where}.colors`, adoptedPaletteOf, { ...head, colors }),
    schrift: partOf(`${where}.typography`, adoptedPairingOf, { ...typography, ...head }),
    abstaende: partOf(`${where}.spacing`, adoptedScaleOf, { ...spacing, ...head }),
    icons: set,
  };
};

/** The direction with its `foundations` by step. */
const directionInRoundOf = (direction, index) => {
  const where = `Richtung ${index + 1}`;
  const foundations = foundationsOf(direction?.foundations, headOf(direction, where), `${where}.foundations`);
  const { farben, schrift, abstaende } = foundations;
  const fonts = { heading: schrift.heading.font, body: schrift.body.font };

  return {
    ...directionOf({ ...direction, colors: farben.colors, fonts, radius: abstaende.radius.md }, index),
    foundations,
  };
};

/** The drawn icon sets of the directions of `round`, as the icon round `iconSvgsOf` reads: they lie in `start/icons-round-direction-<n>/<id>/`. */
export const drawnIconsOf = (round) => {
  const number = `direction-${round.number}`;
  const drawn = round.directions.filter(({ foundations }) => foundations.icons.set === DRAWN_SET);

  return {
    number,
    sets: drawn.map(({ id }) => ({ id, set: DRAWN_SET, svgKey: drawnIconsKeyOf(round.number, id) })),
  };
};

/** The `iconSvgs` key of the drawn icons of direction `id` of round `number`. */
export const drawnIconsKeyOf = (number, id) => `${DRAWN_SET}:direction-${number}:${id}`;

/** The round number of a `start/round-<n>.json` file name, or null for any other file. */
export function roundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Whether a `start/round-<n>.json` was written before a direction carried its foundations. */
export const isWithoutFoundations = (text) => {
  try {
    const { directions } = JSON.parse(text);

    return directions.length > 0 && directions.every((direction) => direction && !('foundations' in direction));
  } catch {
    return false;
  }
};

/** Parses one `start/round-<n>.json`, a round of two to four visual directions. */
export function directionRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.directions) || data.directions.length < 2 || data.directions.length > 4) {
    throw new Error('"directions" braucht zwei bis vier Richtungen');
  }

  const directions = data.directions.map(directionInRoundOf);
  if (new Set(directions.map((direction) => direction.id)).size !== directions.length) {
    throw new Error('Jede Richtung braucht eine eigene "id"');
  }

  return { number, note: isText(data.note) ? data.note.trim() : '', directions, replies: repliesOf(data.replies) };
}

/** Parses `start/direction.json`, the adopted direction with its round and id. */
export function adoptedDirectionOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');

  return { round: data.round, ...directionOf(data, 0) };
}
