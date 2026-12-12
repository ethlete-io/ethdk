import type { ReadyFinding } from './ready-checks.mts';
import { LAYOUT_HINT_TITLES } from './ready-checks.mts';

const DIRECTION_HINT = /^Richtung ([\w-]+(?:, [\w-]+)*)(?: \([^)]*\))?: ([\s\S]*)$/u;
const GROUP_COUNT = / \(\d+x\)$/u;

/** The hints of a ready pass per direction, in the order ready found them, without the "Richtung x:" lead; the cell shows layout facts itself. */
export const hintsByDirectionOf = (findings: readonly ReadyFinding[]) => {
  const byDirection = new Map<string, string[]>();
  const layoutHint = new RegExp(`^(?:${LAYOUT_HINT_TITLES.join('|')}):`, 'u');

  for (const { message, severity } of findings) {
    const [, keys, text] = DIRECTION_HINT.exec(message) ?? [];
    if (severity !== 'hint' || !keys || !text || layoutHint.test(text)) continue;

    const directions = keys.split(', ');
    const own = directions.length > 1 ? text.replace(GROUP_COUNT, '') : text;

    for (const key of directions) byDirection.set(key, [...(byDirection.get(key) ?? []), own]);
  }

  return byDirection;
};
