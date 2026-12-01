import { SketchChange } from '../../../host/design';
import { VariantCellEdge } from '../variant-cell/variant-cell.component';
import { SKETCH_CURRENT, SketchRow } from './sketches-sample';

type Box = SketchChange['box'];

const MARGIN = 24;
const EVERYWHERE = 0.8;

export type SketchCropGroup = {
  states: string[];
  change: SketchChange;
  crop: Box;
  magnify: number;
  whole: boolean;
};

/** Whether `box` covers so much of the picture of `change` that the whole picture counts as changed. */
export const coversEverything = (change: Pick<SketchChange, 'width' | 'height'>, box: Box) =>
  box.width * box.height >= change.width * change.height * EVERYWHERE;

const unionOf = (boxes: Box[]): Box => {
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));

  return {
    x: left,
    y: top,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - left,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - top,
  };
};

export const cropOf = (change: Pick<SketchChange, 'width' | 'height'>, box: Box): Box => {
  const x = Math.max(0, box.x - MARGIN);
  const y = Math.max(0, box.y - MARGIN);

  return {
    x,
    y,
    width: Math.min(change.width, box.x + box.width + MARGIN) - x,
    height: Math.min(change.height, box.y + box.height + MARGIN) - y,
  };
};

/**
 * The changed states of the variant rows, one group per crop: states whose every variant changes the same pixels in
 * the same place form one group, in the order the rows list them. A state without a measured change is in no group.
 * A group is `whole` when its crop is the whole picture.
 */
export const cropGroupsOf = (rows: readonly SketchRow[]): SketchCropGroup[] => {
  const variants = rows.filter((row) => row.key !== SKETCH_CURRENT);
  const states = [...new Set(variants.flatMap((row) => row.shots.map((shot) => shot.state)))];
  const groups = new Map<string, SketchCropGroup>();

  for (const state of states) {
    const changes = variants.flatMap((row) => row.shots.find((shot) => shot.state === state)?.change ?? []);
    const [first] = changes;

    if (!first) continue;

    const key = JSON.stringify(variants.map((row) => row.shots.find((shot) => shot.state === state)?.change ?? null));
    const known = groups.get(key);

    if (known) {
      known.states.push(state);
      continue;
    }

    const crop = cropOf(first, unionOf(changes.map((change) => change.box)));

    groups.set(key, {
      states: [state],
      change: first,
      crop,
      magnify: first.width / crop.width,
      whole: crop.width >= first.width && crop.height >= first.height,
    });
  }

  return [...groups.values()];
};

/** The edges of the picture of `group` its crop cuts: where the picture goes on past the cropped view. */
export const cutEdgesOf = ({ change, crop }: Pick<SketchCropGroup, 'change' | 'crop'>): VariantCellEdge[] => [
  ...(crop.y > 0 ? (['top'] as const) : []),
  ...(crop.x + crop.width < change.width ? (['right'] as const) : []),
  ...(crop.y + crop.height < change.height ? (['bottom'] as const) : []),
  ...(crop.x > 0 ? (['left'] as const) : []),
];
