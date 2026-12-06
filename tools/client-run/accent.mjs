import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ACCENT = /--color-et-accent:\s*rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)/;

const DARK_GROUND = /\.et-surface--dark\s*\{[^}]*?--et-surface-background:\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*;/;

const hexOf = (match) =>
  `#${match
    .slice(1, 4)
    .map((channel) => Number(channel).toString(16).padStart(2, '0'))
    .join('')}`;

/** The product accent a 46 B catalog page declares, as `#rrggbb`; throws when the page declares none. */
export const accentOf = (html) => {
  const match = ACCENT.exec(html);
  if (!match) throw new Error('the 46 B catalog declares no --color-et-accent');
  return hexOf(match);
};

/** The dark surface background a 46 B catalog page declares, as `#rrggbb`; throws when the page declares none. */
export const darkGroundOf = (html) => {
  const match = DARK_GROUND.exec(html);
  if (!match) throw new Error('the 46 B catalog declares no .et-surface--dark background');
  return hexOf(match);
};

const catalogOf = (referenceDir) => readFileSync(join(referenceDir, 'katalog-46b-desktop.html'), 'utf8');

export const referenceAccentOf = (referenceDir) => accentOf(catalogOf(referenceDir));

export const referenceDarkGroundOf = (referenceDir) => darkGroundOf(catalogOf(referenceDir));
