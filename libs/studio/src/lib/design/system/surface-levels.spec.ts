import { describe, expect, it } from 'vitest';
import { closeSurfaceLevelsOf, deltaE2000, SurfaceLevel, surfaceLevelMinDeltaEOf } from './surface-levels';

const level = (name: string, type: string, elevation: number, background: string): SurfaceLevel => ({
  name,
  type,
  elevation,
  background,
});

describe('surface levels', () => {
  it('measures CIEDE2000 between sRGB colours', () => {
    expect(deltaE2000([255, 255, 255], [255, 255, 255])).toBe(0);
    expect(deltaE2000([232, 228, 220], [218, 213, 202])).toBeCloseTo(3.65, 2);
    expect(deltaE2000([0, 0, 0], [255, 255, 255])).toBeCloseTo(100, 0);
  });

  it('reports adjacent levels of one type whose backgrounds barely differ, equal ones as 0', () => {
    const close = closeSurfaceLevelsOf([
      level('page', 'light', 0, '250 248 243'),
      level('card', 'light', 1, '255 255 255'),
      level('raised', 'light', 2, '255 255 255'),
    ]);

    expect(close.map(({ lower, upper, deltaE }) => [lower.name, upper.name, deltaE])).toEqual([
      ['page', 'card', 2.86],
      ['card', 'raised', 0],
    ]);
  });

  it('reports nothing for clearly separated levels, levels of other types or levels that skip one', () => {
    expect(
      closeSurfaceLevelsOf([
        level('base', 'dark', 0, '23 23 23'),
        level('lifted', 'dark', 1, '50 50 50'),
        level('top', 'dark', 2, '82 82 82'),
        level('paper', 'light', 1, '50 50 50'),
        level('far', 'dark', 4, '82 82 82'),
      ]),
    ).toEqual([]);
  });

  it('takes a positive configured threshold and falls back to 5 for any other value', () => {
    expect([2, 0, -1, '2', undefined, Number.NaN].map(surfaceLevelMinDeltaEOf)).toEqual([2, 5, 5, 5, 5, 5]);
  });
});
