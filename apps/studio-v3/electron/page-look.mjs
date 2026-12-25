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

/** The four foundations by step, from `foundations` as the agent writes them; `head` (`id`, `name`, `why`, `recommended`) names whose they are. */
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

/** The few values of `foundations` a direction holds itself. */
export const smallFormOf = ({ farben, schrift, abstaende }) => {
  const { primary, background, text } = farben.colors;

  return {
    colors: { primary, background, text },
    fonts: { heading: schrift.heading.font, body: schrift.body.font },
    radius: Math.round(abstaende.radius.md),
  };
};

/** The look `{ direction, foundations }` a page variant brings along; `direction` has no `sample`, the brand is the product's. */
export const lookOf = (foundations, head) => {
  const read = foundationsOf(foundations, head, `Variante „${head.name}“, foundations`);

  return { direction: { ...head, ...smallFormOf(read) }, foundations: read };
};

/** Whether the `<id>.json` of a page variant brings a look, also a broken one. */
export const bringsLook = (text) => {
  try {
    return JSON.parse(text)?.foundations !== undefined;
  } catch {
    return false;
  }
};

/** The product-relative folder of the icons a start page variant with a look draws: its whole set, or what it needs beyond a shipped one. */
export const lookIconsDirOf = (number, id) => `pages/start/layouts-round-${number}/icons/${id}`;

/** `look` of variant `id` in round `number`, its icons under an `iconSvgs` key of their own. */
export const lookInRoundOf = ({ direction, foundations }, number, id) => ({
  direction,
  foundations: { ...foundations, icons: { ...foundations.icons, svgKey: `look:${number}:${id}` } },
});

/** The icon sets of the looks in a layout round, as the icon round `iconSvgsOf` reads. */
export const lookIconsOf = ({ number, variants }) => ({
  number,
  sets: variants
    .filter(({ look }) => look)
    .map(({ id, look }) => {
      const { set, svgKey } = look.foundations.icons;

      return { id, set, svgKey, dir: lookIconsDirOf(number, id) };
    }),
});
