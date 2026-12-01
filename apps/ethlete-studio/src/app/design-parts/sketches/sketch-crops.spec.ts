import { describe, expect, it } from 'vitest';
import { SketchChange } from '../../../host/design';
import { cropGroupsOf, cutEdgesOf } from './sketch-crops';
import { SketchRow } from './sketches-sample';

const groupOf = (change: SketchChange) => {
  const rows: SketchRow[] = ['current', 'd'].map((key) => ({
    key,
    note: '',
    width: change.width,
    shots: [
      { state: 'winter', changed: key !== 'current', height: change.height, ...(key === 'current' ? {} : { change }) },
    ],
  }));
  const [group] = cropGroupsOf(rows);

  if (!group) throw new Error('no crop group');

  return group;
};

describe('cutEdgesOf (B1094)', () => {
  it('marks no edge on the real winter crop of foundations/logo@snow-busy: only empty page lies beyond it', () => {
    const winter: SketchChange = {
      width: 670,
      height: 438,
      box: { x: 57, y: 57, width: 573, height: 341 },
      pixels: 0,
      regions: 5,
      drawn: { x: 40, y: 40, width: 590, height: 358 },
    };

    expect(cutEdgesOf(groupOf(winter))).toEqual([]);
  });

  it('marks top and left only, where drawn content goes on past a corner crop', () => {
    const corner: SketchChange = {
      width: 800,
      height: 600,
      box: { x: 560, y: 420, width: 180, height: 120 },
      pixels: 0,
      regions: 1,
      drawn: { x: 20, y: 20, width: 744, height: 544 },
    };

    expect(cutEdgesOf(groupOf(corner))).toEqual(['top', 'left']);
  });

  it('marks no edge on a whole picture', () => {
    const whole: SketchChange = {
      width: 300,
      height: 200,
      box: { x: 10, y: 10, width: 280, height: 180 },
      pixels: 0,
      regions: 1,
      drawn: { x: 0, y: 0, width: 300, height: 200 },
    };

    expect(cutEdgesOf(groupOf(whole))).toEqual([]);
  });
});
