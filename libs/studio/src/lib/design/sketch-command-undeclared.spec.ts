import { describe, expect, it, vi } from 'vitest';
import { undeclaredLinesOf } from './sketch-command';
import { addedUndeclaredControlsOf } from './system/complete';
import { partsWithNewControlsOf } from './system/sketch/new-controls-parts';
import { Sketch } from './system/sketch/sketch';
import { ResolvedProduct } from './system/resolve-product';
import { DesignConfig } from './design-config';
import { WarmDraw } from './warm-draw';

vi.mock('./system/complete', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/complete')>()),
  addedUndeclaredControlsOf: vi.fn(async () => ({ findings: [] })),
}));
vi.mock('./system/sketch/new-controls-parts', () => ({ partsWithNewControlsOf: vi.fn() }));
vi.mock('./system/sketch/merge-preview', () => ({
  mergePreviewOf: () => ({ changed: ['elements/hero', 'elements/card'] }),
}));

const options = () => {
  const server = { ssrLoadModule: vi.fn() };

  return {
    target: '/t',
    config: {} as DesignConfig,
    product: { name: 'acme' } as unknown as ResolvedProduct,
    sketch: { target: 'elements/hero', variants: ['a'], rejections: {} } as unknown as Sketch,
    warm: { server: async () => server } as unknown as WarmDraw,
  };
};

describe('undeclaredLinesOf', () => {
  it('draws only the parts partsWithNewControlsOf keeps', async () => {
    vi.mocked(partsWithNewControlsOf).mockResolvedValue(['elements/card']);

    await undeclaredLinesOf(options());

    expect(addedUndeclaredControlsOf).toHaveBeenLastCalledWith(expect.objectContaining({ parts: ['elements/card'] }));
  });

  it('draws nothing when every changed part is dropped', async () => {
    vi.mocked(addedUndeclaredControlsOf).mockClear();
    vi.mocked(partsWithNewControlsOf).mockResolvedValue([]);

    expect(await undeclaredLinesOf(options())).toEqual({ refusals: [], warnings: [] });
    expect(addedUndeclaredControlsOf).not.toHaveBeenCalled();
  });
});
