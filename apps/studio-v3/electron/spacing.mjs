import { repliesOf } from './replies.mjs';

export const STEP_COUNT = 7;
export const RADIUS_KEYS = ['sm', 'md', 'lg'];

const ROUND_FILE = /^spacing-round-(\d+)\.json$/;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const pixelsOf = (value, where, { positive = false } = {}) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (positive && value === 0)) {
    throw new Error(`${where} muss eine Zahl ${positive ? 'über' : 'ab'} 0 sein`);
  }

  return value;
};

const stepsOf = (steps, where) => {
  if (!Array.isArray(steps) || steps.length !== STEP_COUNT) {
    throw new Error(`${where}.steps braucht genau ${STEP_COUNT} Stufen`);
  }

  return steps.map((step, index) => pixelsOf(step, `${where}.steps[${index}]`));
};

const radiusOf = (radius, where) =>
  Object.fromEntries(RADIUS_KEYS.map((key) => [key, pixelsOf(radius?.[key], `${where}.radius.${key}`)]));

const scaleOf = (scale, index) => {
  const where = `Abstandsskala ${index + 1}`;
  if (!scale || !isText(scale.id)) throw new Error(`${where} braucht "id"`);
  const base = pixelsOf(scale.base, `${where}.base`, { positive: true });
  const steps = stepsOf(scale.steps, where);
  const tooLarge = steps.findIndex((step) => !Number.isFinite(base * step));
  if (tooLarge !== -1) throw new Error(`${where}: base × steps[${tooLarge}] ist zu groß`);

  return {
    id: scale.id.trim(),
    name: textOf(scale.name, `${where}.name`),
    why: textOf(scale.why, `${where}.why`),
    recommended: scale.recommended === true,
    base,
    steps,
    radius: radiusOf(scale.radius, where),
  };
};

/** The round number of a `start/spacing-round-<n>.json` file name, or null for any other file. */
export function spacingRoundNumberOf(fileName) {
  const match = ROUND_FILE.exec(fileName);

  return match ? Number(match[1]) : null;
}

/** Parses one `start/spacing-round-<n>.json`, a round of two to four spacing scales with corner radii. */
export function scaleRoundOf(text, number) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.scales) || data.scales.length < 2 || data.scales.length > 4) {
    throw new Error('"scales" braucht zwei bis vier Abstandsskalen');
  }

  const scales = data.scales.map(scaleOf);
  if (new Set(scales.map((scale) => scale.id)).size !== scales.length) {
    throw new Error('Jede Abstandsskala braucht eine eigene "id"');
  }

  return { number, note: isText(data.note) ? data.note.trim() : '', scales, replies: repliesOf(data.replies) };
}

/** Parses `foundations/spacing/spacing.json`, the adopted scale with its round. */
export function adoptedScaleOf(text) {
  const data = JSON.parse(text);
  if (!data || typeof data.round !== 'number') throw new Error('"round" fehlt');

  return { round: data.round, ...scaleOf(data, 0) };
}

/** The product's `foundations/spacing/spacing.css`: the SDK spacing base, the named steps and the radius tokens. */
export function spacingCssOf(scale) {
  const { sm, md, lg } = scale.radius;
  const lines = [
    `--et-spacing: ${scale.base}px;`,
    ...scale.steps.map((step, index) => `--space-${index + 1}: calc(var(--et-spacing) * ${step});`),
    `--et-radius-xs: ${sm}px;`,
    `--et-radius-sm: ${sm}px;`,
    `--et-radius-md: ${md}px;`,
    `--et-radius-lg: ${lg}px;`,
    `--et-radius-xl: ${lg}px;`,
    '--et-radius-full: 9999px;',
  ].map((line) => `  ${line}`);

  return `:root {\n${lines.join('\n')}\n}\n`;
}
