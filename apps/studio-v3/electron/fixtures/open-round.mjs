import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const OPEN_ROUND = 'pages/start/layouts-round-1';
export const STANDING = ['dritte', 'seite', 'zweite'];

/** Gives the open start round of the product folder `product` a third variant. */
export const withThird = async (product) => {
  const round = join(product, OPEN_ROUND);
  for (const type of ['html', 'css', 'component.ts'])
    await cp(join(round, `zweite.${type}`), join(round, `dritte.${type}`));
  const meta = JSON.parse(await readFile(join(round, 'zweite.json'), 'utf8'));
  await writeFile(join(round, 'dritte.json'), JSON.stringify({ ...meta, name: 'Dritte' }));
};

/** The files that rewrite the variants `ids` of the open round, and the writes that start them. */
export const rewrittenOf = (ids, { html, css }) => ({
  starts: ids.map((id) => `${OPEN_ROUND}/${id}.html`),
  files: Object.fromEntries(
    ids.flatMap((id) => [
      [`${OPEN_ROUND}/${id}.html`, html(id)],
      [`${OPEN_ROUND}/${id}.css`, css(id)],
    ]),
  ),
});
