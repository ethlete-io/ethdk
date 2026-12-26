// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { OutlineRow } from './page-outline';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { OpenRound } from './studio-state';

type Row = OutlineRow & { disabled: boolean };

const PREFIX = 'varianten:';

export const variantsValueOf = ({ kind, targetId, number }: OpenRound) =>
  `${PREFIX}${JSON.stringify([kind, targetId, number])}`;

export const isVariantsValue = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(PREFIX);

export const openRoundIn = (rounds: readonly OpenRound[], value: string) =>
  rounds.find((round) => variantsValueOf(round) === value) ?? null;

const labelOf = ({ kind, count }: OpenRound) =>
  kind === 'new'
    ? `${count} ${count === 1 ? 'neuer Abschnitt' : 'neue Abschnitte'}`
    : `${count} ${count === 1 ? 'Variante' : 'Varianten'}`;

const rowOf = (round: OpenRound, name?: string): Row => ({
  value: variantsValueOf(round),
  label: name ? `${name}: ${labelOf(round)}` : labelOf(round),
  disabled: false,
  children: [],
});

const withRowIn = <T extends OutlineRow>(
  rows: readonly T[],
  { isPart, row }: { isPart: (row: OutlineRow) => boolean; row: Row },
): T[] | null => {
  for (const [at, part] of rows.entries()) {
    const children = isPart(part) ? [row, ...part.children] : withRowIn(part.children, { isPart, row });
    if (children) return rows.map((row, index) => (index === at ? { ...part, children } : row));
  }

  return null;
};

/** `rows` of „Aufbau“ with a row for each of `rounds` under the part it is for; what is open as a whole, or has no row here, stands first. */
export const withVariantRowsOf = (
  rows: readonly Row[],
  {
    rounds,
    alone,
    nameOf,
    sectionValueOf,
  }: {
    rounds: readonly OpenRound[];
    /** The component opened by itself, whose content `rows` then are. */
    alone: string | null;
    nameOf: (round: OpenRound) => string | undefined;
    sectionValueOf: (id: string) => string;
  },
): Row[] => {
  const first: Row[] = [];
  let tree = [...rows];
  for (const round of rounds) {
    const { kind, targetId } = round;
    if (alone !== null) {
      if (kind === 'component' && targetId === alone) first.push(rowOf(round));
      continue;
    }
    if (kind === 'page' || kind === 'new') {
      first.push(rowOf(round));
      continue;
    }
    const isPart = (row: OutlineRow) =>
      kind === 'section' ? row.value === sectionValueOf(targetId) : row.component === targetId;
    const placed = withRowIn(tree, { isPart, row: rowOf(round) });
    if (placed) tree = placed;
    else first.push(rowOf(round, nameOf(round)));
  }

  return [...first, ...tree];
};
