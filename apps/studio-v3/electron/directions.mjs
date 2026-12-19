import { repliesOf } from './replies.mjs';

export const DIRECTION_FONTS = ['Inter', 'Jost', 'Serif'];

const ROUND_FILE = /^round-(\d+)\.json$/;
const HEX = /^#[0-9a-f]{6}$/i;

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
  if (!DIRECTION_FONTS.includes(value)) throw new Error(`${where} muss ${DIRECTION_FONTS.join(', ')} sein`);

  return value;
};

const navOf = (nav, where) => {
  if (nav === undefined) return [];
  if (!Array.isArray(nav) || nav.length === 1 || nav.length > 4)
    throw new Error(`${where}.sample.nav braucht zwei bis vier Wörter`);

  return nav.map((label, index) => textOf(label, `${where}.sample.nav[${index}]`));
};

const sampleOf = (sample, where) => {
  if (!sample || !Array.isArray(sample.cards) || sample.cards.length !== 3) {
    throw new Error(`${where}.sample braucht genau drei "cards"`);
  }

  return {
    brand: textOf(sample.brand, `${where}.sample.brand`),
    headline: textOf(sample.headline, `${where}.sample.headline`),
    subline: textOf(sample.subline, `${where}.sample.subline`),
    button: textOf(sample.button, `${where}.sample.button`),
    nav: navOf(sample.nav, where),
    cards: sample.cards.map((card, index) => ({
      title: textOf(card?.title, `${where}.sample.cards[${index}].title`),
      text: textOf(card?.text, `${where}.sample.cards[${index}].text`),
    })),
  };
};

const directionOf = (direction, index) => {
  const where = `Richtung ${index + 1}`;
  if (!direction || !isText(direction.id)) throw new Error(`${where} braucht "id"`);
  const radius = direction.radius;
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < 0) {
    throw new Error(`${where}.radius muss eine Zahl ab 0 sein`);
  }

  return {
    id: direction.id.trim(),
    name: textOf(direction.name, `${where}.name`),
    why: textOf(direction.why, `${where}.why`),
    recommended: direction.recommended === true,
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
    sample: sampleOf(direction.sample, where),
  };
};

/** The round number of a `start/round-<n>.json` file name, or null for any other file. */
export function roundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Parses one `start/round-<n>.json`, a round of two to four visual directions. */
export function directionRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.directions) || data.directions.length < 2 || data.directions.length > 4) {
    throw new Error('"directions" braucht zwei bis vier Richtungen');
  }

  const directions = data.directions.map(directionOf);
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
