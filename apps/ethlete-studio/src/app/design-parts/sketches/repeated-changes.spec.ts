import { describe, expect, it } from 'vitest';
import { SketchChange } from '../../../host/design';
import { foldRepeatedChangesOf } from './repeated-changes';
import { SketchRow } from './sketches-sample';

const change = (x: number): SketchChange => ({
  width: 400,
  height: 300,
  box: { x, y: 10, width: 80, height: 30 },
  pixels: 120,
  regions: 1,
  areas: [{ x, y: 10, width: 80, height: 30 }],
});

const rowsOf = (changes: Record<string, SketchChange>): SketchRow[] =>
  ['current', 'a'].map((key) => ({
    key,
    note: '',
    width: 400,
    shots: Object.entries(changes).map(([state, drawn]) => ({
      state,
      changed: key !== 'current',
      height: 300,
      ...(key === 'current' ? {} : { change: drawn }),
    })),
  }));

describe('foldRepeatedChangesOf (B1259)', () => {
  it('lists states whose change is pixel-equal once and names the folded states on that cell', () => {
    const rows = rowsOf({
      a: change(5),
      b: change(5),
      c: change(5),
      d: change(5),
      e: change(5),
      odd: change(90),
    });
    const folded = foldRepeatedChangesOf(rows);

    expect(folded.map((row) => row.shots.map((shot) => shot.state))).toEqual([
      ['a', 'odd'],
      ['a', 'odd'],
    ]);
    expect(folded[1]?.shots[0]?.repeats).toEqual(['b', 'c', 'd', 'e']);
    expect(folded[1]?.shots[1]?.repeats).toBeUndefined();
  });

  it('keeps a small group of equal changes as separate states', () => {
    const rows = rowsOf({ a: change(5), b: change(5), c: change(5), odd: change(90) });

    expect(foldRepeatedChangesOf(rows)[1]?.shots.map((shot) => shot.state)).toEqual(['a', 'b', 'c', 'odd']);
  });
});
