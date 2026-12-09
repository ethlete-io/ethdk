export type Rect = { x: number; y: number; width: number; height: number };

export type CutSide = 'top' | 'right' | 'bottom' | 'left';

export type CutEdge = { side: CutSide; x: number; y: number; length: number };

const TOLERANCE = 1;

/**
 * The stretches of the clip box's border that cut through `box`, one per side where `box` reaches past `clip`.
 * Horizontal sides run from `x` along the width, vertical sides from `y` along the height.
 */
export const cutEdgesOf = (box: Rect, clip: Rect): CutEdge[] => {
  const left = Math.max(box.x, clip.x);
  const right = Math.min(box.x + box.width, clip.x + clip.width);
  const top = Math.max(box.y, clip.y);
  const bottom = Math.min(box.y + box.height, clip.y + clip.height);
  const across = Math.max(right - left, 0);
  const along = Math.max(bottom - top, 0);
  const edges: CutEdge[] = [];

  if (box.y < clip.y - TOLERANCE) edges.push({ side: 'top', x: left, y: clip.y, length: across });
  if (box.x + box.width > clip.x + clip.width + TOLERANCE)
    edges.push({ side: 'right', x: clip.x + clip.width, y: top, length: along });
  if (box.y + box.height > clip.y + clip.height + TOLERANCE)
    edges.push({ side: 'bottom', x: left, y: clip.y + clip.height, length: across });
  if (box.x < clip.x - TOLERANCE) edges.push({ side: 'left', x: clip.x, y: top, length: along });

  return edges;
};
