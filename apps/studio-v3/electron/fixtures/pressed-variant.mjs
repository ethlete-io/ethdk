import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const ROUND = 'pages/start/layouts-round-1';
const jsonOf = (press) => JSON.stringify({ name: 'Variante', why: 'Weil.', press });

/** `files` of a product with its start page a second time, as the one variant of a round. */
export const withVariant = (files) => ({
  ...files,
  ...Object.fromEntries(
    ['html', 'css', 'component.ts'].map((ending) => [`${ROUND}/seite.${ending}`, files[`pages/start/page.${ending}`]]),
  ),
  [`${ROUND}/seite.json`]: jsonOf([]),
});

export const variantFrame = (device) => `r1:seite:${device}`;

/** Marks the elements with these ids as pressed in the variant, as the agent does; none shows it closed again. */
export const pressVariant = (product, ...ids) => writeFile(join(product, ROUND, 'seite.json'), jsonOf(ids));
