import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partsWithNewControlsOf } from './new-controls-parts';
import { unchangedStatesOf } from './unchanged-states';
import { ResolvedProduct } from '../resolve-product';
import { Sketch } from './sketch';
import { overlaySketch } from './overlay';

vi.mock('./unchanged-states', () => ({ unchangedStatesOf: vi.fn() }));
vi.mock('./overlay', () => ({
  overlaySketch: vi.fn(() => ({
    sketched: ['elements/hero'],
    parts: [{ layer: 'elements', name: 'hero', file: '/sketch/hero.ts' }],
  })),
}));

const product = {
  name: 'acme',
  parts: [{ layer: 'elements', name: 'hero', file: '/product/hero.ts' }],
} as unknown as ResolvedProduct;
const sketch = { target: 'elements/hero' } as unknown as Sketch;
const controls = { send: { kind: 'button' } };

const run = (modules: Record<string, unknown>, parts = ['elements/hero']) =>
  partsWithNewControlsOf({
    product,
    sketch,
    variant: 'a',
    parts,
    load: async ({ file }) => ({ default: modules[file] }),
  });

describe('partsWithNewControlsOf', () => {
  beforeEach(() => vi.mocked(unchangedStatesOf).mockResolvedValue(['rest', 'open']));

  it('drops a held part whose states and controls match the product', async () => {
    const same = { states: { rest: {}, open: {} }, controls };

    expect(await run({ '/sketch/hero.ts': same, '/product/hero.ts': same })).toEqual([]);
  });

  it('keeps a part with a state the product does not draw alike', async () => {
    const drawn = { states: { rest: {}, open: {}, busy: {} }, controls };

    expect(await run({ '/sketch/hero.ts': drawn, '/product/hero.ts': drawn })).toEqual(['elements/hero']);
  });

  it('keeps a part whose controls differ from the product', async () => {
    const states = { rest: {}, open: {} };

    expect(
      await run({ '/sketch/hero.ts': { states, controls: {} }, '/product/hero.ts': { states, controls } }),
    ).toEqual(['elements/hero']);
  });

  it('keeps a part whose stylesheet differs without comparing its states', async () => {
    const same = { states: { rest: {}, open: {} }, controls };

    vi.mocked(unchangedStatesOf).mockClear();
    vi.mocked(overlaySketch).mockReturnValueOnce({
      sketched: ['elements/hero'],
      parts: [{ layer: 'elements', name: 'hero', file: '/sketch/hero.ts', cssSource: '.a{}' }],
    } as never);

    expect(await run({ '/sketch/hero.ts': same, '/product/hero.ts': same })).toEqual(['elements/hero']);
    expect(unchangedStatesOf).not.toHaveBeenCalled();
  });

  it('keeps a part the variant does not hold of its own', async () => {
    expect(await run({}, ['elements/other'])).toEqual(['elements/other']);
  });
});
