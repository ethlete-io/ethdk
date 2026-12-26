import { describe, expect, it } from 'vitest';
import { elementsBetween, landingShifts, resolveLanding } from './sortable-geometry';

const slots = [
  { start: 0, size: 40 },
  { start: 50, size: 100 },
  { start: 190, size: 40 },
];

describe('sortable geometry', () => {
  it('lands past a taller neighbour once the item is closer to the far side of it', () => {
    expect(resolveLanding({ slots, from: 0, to: 0, start: 40 })).toBe(0);
    expect(resolveLanding({ slots, from: 0, to: 0, start: 80 })).toBe(1);
    expect(resolveLanding({ slots, from: 2, to: 2, start: 100 })).toBe(1);
  });

  it('keeps the current place inside the dead zone between two places', () => {
    expect(resolveLanding({ slots, from: 0, to: 0, start: 56 })).toBe(0);
    expect(resolveLanding({ slots, from: 0, to: 1, start: 54 })).toBe(1);
  });

  it('closes the space of the moved item and keeps the space between two places in the order', () => {
    expect(landingShifts({ slots, from: 0, to: 1 })).toEqual({ slotShifts: [110, -50, 0], gapShifts: [60, 0, 0] });
    expect(landingShifts({ slots, from: 1, to: 1 })).toEqual({ slotShifts: [0, 0, 0], gapShifts: [0, 0, 0] });
  });

  it('finds the rows between two items, also when each item has its own wrapper', () => {
    const root = document.createElement('div');

    root.innerHTML = '<p><i id="a"></i></p><hr /><hr /><p><i id="b"></i></p>';

    const [before, after] = [...root.querySelectorAll('i')];
    const rows = before && after ? elementsBetween({ before, after }) : [];

    expect(rows.map((row) => row.tagName)).toEqual(['HR', 'HR']);
  });
});
