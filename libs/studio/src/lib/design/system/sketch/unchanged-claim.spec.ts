import { describe, expect, it } from 'vitest';
import { Sketch } from './sketch';
import { unchangedClaimLinesOf, unchangedClaimOf } from './unchanged-claim';

const sketchOf = (notes: Record<string, string>) =>
  ({
    targets: ['components/search-capsule'],
    variantInfo: Object.fromEntries(Object.entries(notes).map(([variant, note]) => [variant, { round: 'r1', note }])),
  }) as unknown as Sketch;

describe('unchangedClaimOf', () => {
  it('finds a claim that the variant keeps the part as it is', () => {
    expect(unchangedClaimOf('Die alte Kapsel unverändert: 52 px hohe Pille')).toBe('unverändert');
    expect(unchangedClaimOf('Today: the card as it ships')).toBe('Today');
    expect(unchangedClaimOf('Der alte Look mit Plakat')).toBe('alte Look');
    expect(unchangedClaimOf('Keeps the poster unchanged')).toBe('unchanged');
  });

  it('finds none in a note that names a change', () => {
    expect(unchangedClaimOf('Das Plakat entfällt, Logo auf dem Hintergrundbild')).toBeNull();
    expect(unchangedClaimOf('Filter als Pille; heute fehlt der Rand')).toBeNull();
    expect(unchangedClaimOf(undefined)).toBeNull();
  });
});

describe('unchangedClaimLinesOf', () => {
  it('refuses a variant that claims unchanged but changes states of the merged part', () => {
    const lines = unchangedClaimLinesOf({
      sketch: sketchOf({ a: 'Die alte Kapsel unverändert', b: 'Filter als Pille' }),
      changes: [
        { variant: 'a', changed: 2, change: 'variant a changes desktop, phone' },
        { variant: 'b', changed: 3, change: 'variant b changes desktop, scrolled, phone' },
      ],
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('UNCHANGED-CLAIM variant a of components/search-capsule says "unverändert"');
    expect(lines[0]).toContain('variant a changes desktop, phone');
  });

  it('passes a claim whose shots match, and a change that was not counted', () => {
    expect(
      unchangedClaimLinesOf({
        sketch: sketchOf({ a: 'unchanged', b: 'unchanged' }),
        changes: [
          { variant: 'a', changed: 0, change: null },
          { variant: 'b', changed: null, change: 'variant b does not load' },
        ],
      }),
    ).toEqual([]);
  });
});
