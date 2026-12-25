import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { adoptedPaletteOf } from './colors.mjs';
import { adoptedIconsOf } from './icons.mjs';
import { adoptedScaleOf } from './spacing.mjs';
import { adoptedPairingOf } from './typography.mjs';

/** The `round` of a foundation file whose values came with a direction or a page, not from a round of its own. */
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

export const foundationsOf = (foundations, head, where) => {
  if (!foundations) throw new Error(`${where} fehlt`);
  const { colors, typography, spacing, icons } = foundations;

  return {
    farben: partOf(`${where}.colors`, adoptedPaletteOf, { ...head, colors }),
    schrift: partOf(`${where}.typography`, adoptedPairingOf, { ...typography, ...head }),
    abstaende: partOf(`${where}.spacing`, adoptedScaleOf, { ...spacing, ...head }),
    icons: partOf(`${where}.icons`, adoptedIconsOf, { ...icons, id: head.id }),
  };
};

export const smallFormOf = ({ farben, schrift, abstaende }) => {
  const { primary, background, text } = farben.colors;

  return {
    colors: { primary, background, text },
    fonts: { heading: schrift.heading.font, body: schrift.body.font },
    radius: Math.round(abstaende.radius.md),
  };
};

export const lookOf = (foundations, head) => {
  const read = foundationsOf(foundations, head, `Variante „${head.name}“, foundations`);

  return { direction: { ...head, ...smallFormOf(read) }, foundations: read };
};

export const bringsLook = (text) => {
  try {
    return JSON.parse(text)?.foundations !== undefined;
  } catch {
    return false;
  }
};

/** Whether the file at `path` of the product `folder` belongs to a page round and draws with the look its variant brings, not with the foundations of the product. */
export const drawsOwnLook = async (folder, path) => {
  const dir = dirname(path);
  if (!/^layouts-round-\d+$/u.test(basename(dir))) return false;
  const textOf = (file) => readFile(join(folder, dir, file), 'utf8').catch(() => null);
  const own = await textOf(`${basename(path).split('.')[0]}.json`);
  if (own !== null) return bringsLook(own);
  const variants = (await readdir(join(folder, dir))).filter((file) => file.endsWith('.json'));

  return (await Promise.all(variants.map(textOf))).some(bringsLook);
};

export const lookIconsDirOf = (number, id) => `pages/start/layouts-round-${number}/icons/${id}`;

export const lookInRoundOf = ({ direction, foundations }, number, id) => ({
  direction,
  foundations: { ...foundations, icons: { ...foundations.icons, svgKey: `look:${number}:${id}` } },
});

export const lookIconsOf = ({ number, variants }) => ({
  number,
  sets: variants
    .filter(({ look }) => look)
    .map(({ id, look }) => {
      const { set, svgKey } = look.foundations.icons;

      return { id, set, svgKey, dir: lookIconsDirOf(number, id) };
    }),
});
