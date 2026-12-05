import { ShotFrame } from '../../host/design';
import { CURRENT, SketchRowOf } from './system-tree';

type FrameSize = { width?: number; height?: number };

/**
 * The size of each shot of `rows` by its `<row> <state>` key: the frame the design server lists for it (`frames`),
 * else the width of its loaded picture (`pictures`) for a fitted shot, with every side a live frame reported (`live`)
 * over it. An inherited state takes the product's frame.
 */
export const shotSizesOf = ({
  rows,
  part,
  frames = [],
  pictures = {},
  live,
}: {
  rows: readonly SketchRowOf[];
  part: string;
  frames?: readonly ShotFrame[];
  pictures?: Record<string, { width: number }>;
  live: Record<string, FrameSize>;
}): Record<string, FrameSize> => {
  const listed: Record<string, FrameSize> = Object.fromEntries(
    rows.flatMap((row) =>
      row.shots.flatMap((shot) => {
        const variant = row.key === CURRENT || shot.inherited ? null : row.key;
        const { state, size } = shot.place;
        const entry = frames.find(
          (entry) =>
            entry.part === part &&
            entry.variant === variant &&
            entry.state === state &&
            (size === undefined || entry.preset === size || entry.width === Number(size)),
        );
        const key = `${row.key} ${shot.state}`;
        const picture = size === undefined ? pictures[key] : undefined;

        if (entry) return [[key, entry.frame] as const];

        return picture ? [[key, { width: picture.width }] as const] : [];
      }),
    ),
  );

  return {
    ...listed,
    ...Object.fromEntries(Object.entries(live).map(([key, size]) => [key, { ...listed[key], ...size }])),
  };
};

/**
 * The width of a sketch row: its widest shot once every shot has a width in `sizes`, else `fallback`, so a row the
 * listing misses a shot of does not narrow to its known shots and widen again as the rest report.
 */
export const rowWidthOf = ({
  row,
  sizes,
  fallback,
}: {
  row: SketchRowOf;
  sizes: Record<string, FrameSize>;
  fallback: number | undefined;
}) => {
  const widths = row.shots.map((shot) => sizes[`${row.key} ${shot.state}`]?.width);

  return widths.every((width) => width !== undefined) && widths.length > 0 ? Math.max(...widths) : fallback;
};

/**
 * The declared width of a sketch row, narrowed to its widest shot at that width once every such shot is measured
 * narrower, so a frame hugs a part that paints less than the declared width.
 */
export const declaredRowWidthOf = ({
  row,
  width,
  sizes,
}: {
  row: SketchRowOf;
  width: number;
  sizes: Record<string, FrameSize>;
}) => {
  const shots = row.shots.filter((shot) => shot.width === undefined);
  const widths = shots.map((shot) => sizes[`${row.key} ${shot.state}`]?.width);
  const declared = shots.every((shot) => Number(shot.place.size) === width);

  return declared && widths.length > 0 && widths.every((measured) => measured !== undefined)
    ? Math.min(width, Math.max(...widths))
    : width;
};

const fittedShotsOf = (row: SketchRowOf) => (row.width === null ? row.shots.filter((shot) => !shot.place.size) : []);

/**
 * A size for each fitted shot of `rows` that `sizes` lacks: the same state of another row, scaled by a state both rows
 * have sized, else the nearest sized shot of its own row. A row without any sized shot gets none.
 */
export const estimatedSizesOf = ({
  rows,
  sizes,
}: {
  rows: readonly SketchRowOf[];
  sizes: Record<string, FrameSize>;
}): Record<string, FrameSize> => {
  const sizeOf = (row: SketchRowOf, state: string) => sizes[`${row.key} ${state}`];
  const scaled = (side: 'width' | 'height', { row, state }: { row: SketchRowOf; state: string }) => {
    for (const other of rows) {
      const known = other === row ? undefined : sizeOf(other, state)?.[side];

      if (known === undefined) continue;

      for (const shot of fittedShotsOf(row)) {
        const own = sizeOf(row, shot.state)?.[side];
        const theirs = sizeOf(other, shot.state)?.[side];

        if (own !== undefined && theirs) return Math.round((known * own) / theirs);
      }
    }

    return undefined;
  };

  return Object.fromEntries(
    rows.flatMap((row) => {
      const shots = fittedShotsOf(row);

      return shots.flatMap((shot, index) => {
        if (sizeOf(row, shot.state)) return [];

        const nearest = shots
          .map((candidate, at) => ({ size: sizeOf(row, candidate.state), distance: Math.abs(at - index) }))
          .filter((entry): entry is { size: FrameSize; distance: number } => entry.size !== undefined)
          .sort((a, b) => a.distance - b.distance)[0]?.size;
        const width = scaled('width', { row, state: shot.state }) ?? nearest?.width;
        const height = scaled('height', { row, state: shot.state }) ?? nearest?.height;

        return width === undefined && height === undefined
          ? []
          : [
              [
                `${row.key} ${shot.state}`,
                { ...(width === undefined ? {} : { width }), ...(height === undefined ? {} : { height }) },
              ] as const,
            ];
      });
    }),
  );
};
