import { readFileSync } from 'node:fs';

const roundOf = (kind) => JSON.parse(readFileSync(new URL(`./${kind}-round-1.json`, import.meta.url), 'utf8'));

/** Three foundations of a page's own, unlike each other, in the format a first page round needs. */
export const fixtureLooks = () => {
  const { palettes } = roundOf('colors');
  const { pairings } = roundOf('typography');
  const { scales } = roundOf('spacing');
  const { sets } = roundOf('icons');

  return palettes.slice(0, 3).map(({ colors }, at) => {
    const { heading, body } = pairings[at];
    const { base, steps, radius } = scales[at];

    return {
      colors,
      typography: { heading, body },
      spacing: { base, steps, radius },
      icons: { set: sets[at].set },
    };
  });
};
