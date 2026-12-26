import { describe, expect, it } from 'vitest';
import { GridItemPosition, GridLayoutEntry } from '../grid.types';
import {
  clampResizeRect,
  computeGeometry,
  hysteresisRound,
  pixelRectsEqual,
  positionsEqual,
  positionToPixelRect,
  projectDragCell,
  resizeSpanBounds,
  rowsToPixelHeight,
  SNAP_HYSTERESIS,
  snapResizeSpan,
  spanHeight,
  spanWidth,
} from './grid-math';
import {
  autoPlace,
  clampPosition,
  compactLayout,
  computeGridHeight,
  findCollision,
  resolveCollisions,
} from './layout-engine';
import { mapLayoutToBreakpoint, resolveBreakpoint } from './responsive';

const at = (col: number, row: number, colSpan = 1, rowSpan = 1): GridItemPosition => ({ col, row, colSpan, rowSpan });

const entry = (id: string, position: GridItemPosition): GridLayoutEntry => ({ id, position });

const BREAKPOINTS = [
  { name: 'desk', columns: 6, minWidth: 700 },
  { name: 'phone', columns: 2, minWidth: 0 },
];

const DESK_WIDTH = 800;

describe('layout engine', () => {
  it('plans a layout change', () => {
    const board = [entry('one', at(0, 0, 2, 1)), entry('two', at(2, 0, 3, 2)), entry('three', at(0, 1, 2, 1))];

    expect(findCollision({ entries: board, position: at(1, 1, 2, 1) })?.id).toBe('two');
    expect(findCollision({ entries: board, position: at(1, 1, 2, 1), excludeId: 'two' })?.id).toBe('three');
    expect(findCollision({ entries: board, position: at(5, 0) })).toBeUndefined();
    expect(autoPlace({ entries: board, colSpan: 2, rowSpan: 1, columns: 6 })).toEqual(at(0, 2, 2, 1));
    expect(autoPlace({ entries: board, colSpan: 1, rowSpan: 1, columns: 6 })).toEqual(at(5, 0, 1, 1));

    const constraints = { minColSpan: 2, maxColSpan: 4, minRowSpan: 1, maxRowSpan: 2 };

    expect(clampPosition({ position: at(5, -1, 8, 5), constraints, columns: 6 })).toEqual(at(2, 0, 4, 2));

    const moved = resolveCollisions({
      entries: board.map((item) => (item.id === 'three' ? entry('three', at(2, 0, 2, 1)) : item)),
      movedId: 'three',
      columns: 6,
    });

    expect(moved.find((item) => item.id === 'three')?.position).toEqual(at(2, 0, 2, 1));
    expect(
      moved.every((a, i) => moved.slice(i + 1).every((b) => !findCollision({ entries: [a], position: b.position }))),
    ).toBe(true);

    const withoutOne = compactLayout({ entries: board.filter((item) => item.id !== 'one'), columns: 6 });

    expect(withoutOne.find((item) => item.id === 'three')?.position).toEqual(at(0, 0, 2, 1));
    expect(computeGridHeight(board)).toBe(2);
    expect(computeGridHeight([])).toBe(0);

    const phone = mapLayoutToBreakpoint({ entries: board, fromColumns: 6, toColumns: 2 });

    expect(phone.map((item) => item.position)).toEqual([at(0, 0, 2, 1), at(0, 1, 2, 2), at(0, 3, 2, 1)]);
    expect(mapLayoutToBreakpoint({ entries: board, fromColumns: 6, toColumns: 12 })).toBe(board);

    expect(resolveBreakpoint(BREAKPOINTS, 900)).toBe('desk');
    expect(resolveBreakpoint(BREAKPOINTS, 699)).toBe('phone');
  });

  it('computes cell geometry and pixel rects', () => {
    const geometry = computeGeometry({ contentWidth: DESK_WIDTH, columns: 6, gap: 16, rowHeight: 90 });
    const rect = positionToPixelRect(at(2, 0, 3, 2), geometry);

    expect(rect).toEqual({ x: 272, y: 0, width: spanWidth(3, geometry), height: spanHeight(2, geometry) });
    expect([spanWidth(3, geometry), spanHeight(2, geometry)]).toEqual([392, 196]);
    expect(rowsToPixelHeight(2, geometry)).toBe(196);
    expect(rowsToPixelHeight(0, geometry)).toBe(0);
    expect(pixelRectsEqual(rect, { x: 272, y: 0, width: 392, height: 196 })).toBe(true);
    expect(pixelRectsEqual(rect, null)).toBe(false);
    expect(positionsEqual(at(2, 0, 3, 2), at(2, 0, 3, 2))).toBe(true);
    expect(positionsEqual(null, null)).toBe(true);
  });

  it('snaps a gesture to cells with hysteresis', () => {
    const geometry = computeGeometry({ contentWidth: DESK_WIDTH, columns: 6, gap: 16, rowHeight: 90 });
    const midpoint = 1.5 * geometry.strideX;

    expect(projectDragCell({ float: { x: midpoint + 1, y: 0 }, colSpan: 2, geometry, lastTarget: null })).toEqual({
      col: 2,
      row: 0,
    });
    expect(
      projectDragCell({ float: { x: midpoint + 1, y: 0 }, colSpan: 2, geometry, lastTarget: { col: 1, row: 0 } }),
    ).toEqual({ col: 1, row: 0 });
    expect(projectDragCell({ float: { x: 5000, y: -50 }, colSpan: 2, geometry, lastTarget: null })).toEqual({
      col: 4,
      row: 0,
    });

    expect(hysteresisRound(2.5 + SNAP_HYSTERESIS / 2, 2)).toBe(2);
    expect(hysteresisRound(2.5 + SNAP_HYSTERESIS * 2, 2)).toBe(3);
    expect(hysteresisRound(2.4, null)).toBe(2);

    const start = at(3, 0, 2, 1);
    const bounds = resizeSpanBounds({
      edge: 'e',
      start,
      constraints: { minColSpan: 1, maxColSpan: 12, minRowSpan: 1, maxRowSpan: 4 },
      columns: 6,
    });

    expect(bounds).toEqual({ minColSpan: 1, maxColSpan: 3, minRowSpan: 1, maxRowSpan: 4 });

    const startRect = positionToPixelRect(start, geometry);
    const live = clampResizeRect({ edge: 'e', dx: 1000, dy: 0, startRect, bounds, geometry });

    expect(live.width).toBe(spanWidth(3, geometry));
    expect(snapResizeSpan({ edge: 'e', rect: live, start, bounds, geometry, lastSnap: null })).toEqual(at(3, 0, 3, 1));

    const west = resizeSpanBounds({ edge: 'w', start, constraints: bounds, columns: 6 });
    const leftward = clampResizeRect({ edge: 'w', dx: -geometry.strideX, dy: 0, startRect, bounds: west, geometry });

    expect(snapResizeSpan({ edge: 'w', rect: leftward, start, bounds: west, geometry, lastSnap: start })).toEqual(
      at(2, 0, 3, 1),
    );
  });
});
