import { fontNamed, FONTS } from './fonts.mjs';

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

/** Parses `start/direction.json`, the adopted direction with its round and id. */
export function adoptedDirectionOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');

  return { round: data.round, ...directionOf(data, 0) };
}
