import { describe, expect, it } from 'vitest';
import { loadsOf } from './render-check';
import { recordStateWeight, stateWeightOf } from './state-weight';

const frame = (search: string, weight?: number) => ({ search, viewport: { width: 1, height: 1 }, weight });

describe('loadsOf', () => {
  it('draws the heaviest page first and keeps the order of equal weights', () => {
    const frames = [frame('a', 10), frame('b'), frame('c', 900), frame('c', 900), frame('d', 10)];

    expect(loadsOf(frames)).toEqual([[2, 3], [0], [4], [1]]);
  });

  it('keeps the drawing order when no frame has a weight', () => {
    expect(loadsOf([frame('a'), frame('b'), frame('c')])).toEqual([[0], [1], [2]]);
  });
});

describe('stateWeightOf', () => {
  it('keeps the largest size recorded for a state and 0 for an unknown one', () => {
    recordStateWeight({ product: 'p', part: 'x', state: 's', weight: 5 });
    recordStateWeight({ product: 'p', part: 'x', state: 's', weight: 3 });

    expect(stateWeightOf({ product: 'p', part: 'x', state: 's' })).toBe(5);
    expect(stateWeightOf({ product: 'p', part: 'x', state: 'other' })).toBe(0);
  });
});
