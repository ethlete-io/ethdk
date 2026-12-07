import { describe, expect, it } from 'vitest';
import { pairwiseCasesOf, switchCaseRendersOf } from './switch-case-frames';

const themes = {
  color: ['t-error', 't-success'],
  colorTypes: { 't-error': 'error', 't-success': 'success' },
};

describe('switchCaseRendersOf colour switches', () => {
  it('skips every colour type when no theme is registered', () => {
    const { renders, uncheckedTypes } = switchCaseRendersOf({
      state: 'default',
      definition: { switches: { color: ['error', 'success'] } },
      themes: { ...themes, color: [] },
    });

    expect(renders).toEqual([]);
    expect(uncheckedTypes).toEqual(['error', 'success']);
  });

  it('puts the theme name, never the type, into the case', () => {
    const { renders, uncheckedTypes } = switchCaseRendersOf({
      state: 'default',
      definition: { switches: { color: ['error', 'success'] } },
      themes: { color: ['t-error', 't-success'], colorTypes: themes.colorTypes },
    });
    const cases = renders.map((render) => render.case['color']);

    expect(new Set(cases)).toEqual(new Set(['t-error', 't-success']));
    expect(uncheckedTypes).toEqual([]);
  });

  it('skips a type without a registered theme and reports it once', () => {
    const { renders, uncheckedTypes } = switchCaseRendersOf({
      state: 'default',
      definition: { switches: { color: ['error', 'warning', 'default'] } },
      themes: { color: ['t-error'], colorTypes: { 't-error': 'error' } },
    });

    expect(renders.map((render) => render.case['color'])).not.toContain('warning');
    expect(renders.map((render) => render.case['color'])).toContain('default');
    expect(uncheckedTypes).toEqual(['warning']);
  });
});

describe('switchCaseRendersOf cap', () => {
  const definition = { switches: { a: [1, 2, 3, 4], b: [1, 2, 3, 4], c: [1, 2, 3, 4] } };

  it('keeps every case under the cap', () => {
    expect(switchCaseRendersOf({ state: 's', definition, cap: 64 })).toMatchObject({ total: 64 });
  });

  it('draws a pairwise set past the cap instead of the first cases', () => {
    const { renders, total } = switchCaseRendersOf({ state: 's', definition, cap: 40 });
    const pairs = new Set(renders.map((render) => `${render.case['b']}-${render.case['c']}`));

    expect(total).toBe(64);
    expect(renders.length).toBeLessThan(40);
    expect(pairs.size).toBe(16);
  });

  it('covers every value pair of two switches once or more', () => {
    const all = switchCaseRendersOf({ state: 's', definition, cap: 1000 }).renders.map((render) => render.case);
    const set = pairwiseCasesOf(all);

    for (const [x, y] of [
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'c'],
    ] as const)
      expect(new Set(set.map((c) => `${c[x]}-${c[y]}`)).size).toBe(16);
  });
});
