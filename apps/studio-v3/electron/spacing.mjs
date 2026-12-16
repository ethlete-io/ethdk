import { repliesOf } from './replies.mjs';

export const STEP_COUNT = 7;
export const RADIUS_KEYS = ['sm', 'md', 'lg'];

const ROUND_FILE = /^spacing-round-(\d+)\.json$/;
const BASE_RANGE = [2, 8];
const STEP_RANGE = [2, 64];
const RADIUS_RANGE = [0, 32];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const textOf = (value, where) => {
  if (!isText(value)) throw new Error(`${where} fehlt`);

  return value.trim();
};

const wholeIn = (value, [min, max], where) => {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${where} muss eine ganze Zahl von ${min} bis ${max} sein`);
  }

  return value;
};

const stepsOf = (steps, base, where) => {
  if (!Array.isArray(steps) || steps.length !== STEP_COUNT) {
    throw new Error(`${where}.steps braucht genau ${STEP_COUNT} Stufen`);
  }

  return steps.map((step, index) => {
    const at = `${where}.steps[${index}]`;
    if (!Number.isInteger(step) || step < 1) throw new Error(`${at} muss eine ganze Zahl ab 1 sein`);
    if (index > 0 && step <= steps[index - 1]) throw new Error(`${where}.steps muss aufsteigen`);
    const [min, max] = STEP_RANGE;
    if (step * base < min || step * base > max) {
      throw new Error(`${at} × base ergibt ${step * base}px, erlaubt sind ${min} bis ${max}px`);
    }

    return step;
  });
};

const radiusOf = (radius, where) => {
  const values = RADIUS_KEYS.map((key) => wholeIn(radius?.[key], RADIUS_RANGE, `${where}.radius.${key}`));
  if (values.some((value, index) => index > 0 && value < (values[index - 1] ?? 0))) {
    throw new Error(`${where}.radius muss von sm über md bis lg gleich bleiben oder wachsen`);
  }

  return Object.fromEntries(RADIUS_KEYS.map((key, index) => [key, values[index]]));
};

const scaleOf = (scale, index) => {
  const where = `Abstandsskala ${index + 1}`;
  if (!scale || !isText(scale.id)) throw new Error(`${where} braucht "id"`);
  const base = wholeIn(scale.base, BASE_RANGE, `${where}.base`);

  return {
    id: scale.id.trim(),
    name: textOf(scale.name, `${where}.name`),
    why: textOf(scale.why, `${where}.why`),
    recommended: scale.recommended === true,
    base,
    steps: stepsOf(scale.steps, base, where),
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
