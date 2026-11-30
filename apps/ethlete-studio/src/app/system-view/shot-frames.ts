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
