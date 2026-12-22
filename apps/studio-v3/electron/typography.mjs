import { FONTS, fontFileOf, fontLicenseOf, fontNamed } from './fonts.mjs';
import { typeScaleVarsOf } from '../src/app/direction-theme.ts';
import { repliesOf } from './replies.mjs';

const ROUND_FILE = /^typography-round-(\d+)\.json$/;
const BODY_WEIGHT = 400;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const faceOf = (face, where, { weighted }) => {
  const font = fontNamed(face?.font);
  if (!font) throw new Error(`${where}.font muss eine dieser Schriften sein: ${FONTS.map((f) => f.family).join(', ')}`);
  const weight = weighted ? face.weight : BODY_WEIGHT;
  const [min, max] = font.weights;
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < min || weight > max) {
    throw new Error(`${where}.weight muss für ${font.family} eine Zahl von ${min} bis ${max} sein`);
  }

  return { font: font.family, fallback: font.fallback, weight };
};

const pairingOf = (pairing, index) => {
  const where = `Schriftpaar ${index + 1}`;
  if (!pairing || !isText(pairing.id)) throw new Error(`${where} braucht "id"`);

  return {
    id: pairing.id.trim(),
    name: textOf(pairing.name, `${where}.name`),
    why: textOf(pairing.why, `${where}.why`),
    recommended: pairing.recommended === true,
    heading: faceOf(pairing.heading, `${where}.heading`, { weighted: true }),
    body: faceOf(pairing.body, `${where}.body`, { weighted: false }),
  };
};

/** The round number of a `start/typography-round-<n>.json` file name, or null for any other file. */
export function typographyRoundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Parses one `start/typography-round-<n>.json`, a round of two to four heading and body font pairings. */
export function pairingRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.pairings) || data.pairings.length < 2 || data.pairings.length > 4) {
    throw new Error('"pairings" braucht zwei bis vier Schriftpaare');
  }

  const pairings = data.pairings.map(pairingOf);
  if (new Set(pairings.map((pairing) => pairing.id)).size !== pairings.length) {
    throw new Error('Jedes Schriftpaar braucht eine eigene "id"');
  }

  return { number, note: isText(data.note) ? data.note.trim() : '', pairings, replies: repliesOf(data.replies) };
}

/** Parses `foundations/typography/typography.json`, the adopted pairing with its round. */
export function adoptedPairingOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');

  return { round: data.round, ...pairingOf(data, 0) };
}

/** The bundled font and licence files one pairing needs, heading first, without duplicates. */
export const fontFilesOf = (pairing) =>
  [...new Set([pairing.heading.font, pairing.body.font])].flatMap((family) => {
    const font = fontNamed(family);

    return [fontFileOf(font), fontLicenseOf(font)];
  });

const stackOf = (face) => `'${face.font}', ${face.fallback}`;

/** The product's `foundations/typography/typography.css`: font faces from `assets/fonts/`, the font tokens and the text size scale. */
export function typographyCssOf(pairing) {
  const faces = [...new Set([pairing.heading.font, pairing.body.font])].map((family) => {
    const font = fontNamed(family);

    return [
      '@font-face {',
      `  font-family: '${font.family}';`,
      '  font-style: normal;',
      `  font-weight: ${font.weights[0]} ${font.weights[1]};`,
      '  font-display: swap;',
      `  src: url('../../assets/fonts/${fontFileOf(font)}') format('woff2');`,
      '}',
    ].join('\n');
  });

  return `${faces.join('\n\n')}

:root {
  --et-font-family: ${stackOf(pairing.body)};
  --et-font-family-heading: ${stackOf(pairing.heading)};
  --et-font-weight-heading: ${pairing.heading.weight};
${Object.entries(typeScaleVarsOf())
  .map(([name, value]) => `  ${name}: ${value};`)
  .join('\n')}
}

body {
  font-family: var(--et-font-family);
}

@layer base {
  h1,
  h2,
  h3,
  h4 {
    font-family: var(--et-font-family-heading);
    font-weight: var(--et-font-weight-heading);
  }
}
`;
}
