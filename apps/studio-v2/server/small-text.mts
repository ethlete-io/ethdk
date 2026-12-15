import { existsSync, readFileSync } from 'node:fs';
import { withCounts } from '../src/app/layout-hint.mts';
import type { LayoutEntry } from './sketch-clipped.mts';
import { mergedNamesOf } from './merged-parts.mts';
import { cssOf } from './source-css.mts';

/** The smallest text size, in px, a product without declared typography steps is held to. */
export const DEFAULT_TEXT_FLOOR_PX = 12;

const REM_PX = 10;
const SIZE_STEP = /(--et-(?:font-size|text)(?:-[\w-]+)?)\s*:\s*(\d*\.?\d+)(px|rem)\b/gu;
const SIZE_IN_LABEL = /^(.*) (\d*\.?\d+)px$/u;
const SHOWN_GROUPS = 4;

/** The smallest text size the typography foundation's css declares as `--et-font-size-*` or `--et-text-*`, in px; null when it declares none. */
export const smallestTextStepOf = (css: string) => {
  const sizes = [...css.matchAll(SIZE_STEP)].map(
    ([, , value = '0', unit]) => Number(value) * (unit === 'rem' ? REM_PX : 1),
  );

  return sizes.length ? Math.min(...sizes) : null;
};

/** The floor for visible text in a product: its typography foundation's smallest step, else `DEFAULT_TEXT_FLOOR_PX`. */
export const textFloorOf = (designRoot: string, product: string) => {
  const typography = mergedNamesOf(designRoot, product).find(({ part }) => part === 'foundations/typography');

  return (
    (typography && existsSync(typography.file)
      ? smallestTextStepOf(cssOf(readFileSync(typography.file, 'utf8')).join('\n'))
      : null) ?? DEFAULT_TEXT_FLOOR_PX
  );
};

/** The `small` layout labels under `floor` as one hint line, equal ones grouped with their count; null when none is. */
export const smallTextHintOf = (layout: readonly LayoutEntry[], floor: number) => {
  const below = layout.flatMap(({ kind, label }) => {
    const [, text = '', size = '0'] = SIZE_IN_LABEL.exec(label) ?? [];

    return kind === 'small' && Number(size) < floor ? [`${text} ${size}px`] : [];
  });

  if (!below.length) return null;

  const groups = withCounts(below);
  const shown = groups.slice(0, SHOWN_GROUPS).join(', ');
  const more = groups.length > SHOWN_GROUPS ? ` +${groups.length - SHOWN_GROUPS} weitere` : '';

  return (
    `Text unter der kleinsten Schriftstufe des Produkts (${floor}px): ${shown}${more} - ` +
    'nimm die Größe der kleinsten Stufe oder größer (bei einer SDK-Komponente die nächste size oder ihre Größen-Variable, ' +
    'produktweit in den Foundations gesetzt, z. B. --et-badge-font-size für et-badge).'
  );
};
