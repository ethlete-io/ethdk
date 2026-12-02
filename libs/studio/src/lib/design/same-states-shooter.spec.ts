import { describe, expect, it, vi } from 'vitest';
import { DesignConfig } from './design-config';
import { identicalRenderLines } from './ready-shots';
import { sameStateLines } from './same-states';
import { createPartShooter } from './shot';
import { ResolvedProduct } from './system/resolve-product';
import { Sketch } from './system/sketch/sketch';
import { DesignServer, DrawQueue, WarmDraw } from './warm-draw';

vi.mock('./shot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./shot')>()),
  createPartShooter: vi.fn(() => ({ pictureOf: vi.fn() })),
}));

vi.mock('./system/system-modules', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/system-modules')>()),
  createSystemModules: vi.fn(() => ({})),
}));

describe('sameStateLines in a ready run', () => {
  it('shoots on the shooter the other checks of the run share', async () => {
    const server = { httpServer: { address: () => ({ port: 1 }) } } as unknown as DesignServer;
    const warm: WarmDraw = { server: async () => server, queue: () => ({}) as DrawQueue, perRun: true };
    const options = {
      target: '/nowhere',
      config: {} as DesignConfig,
      product: { name: 'acme', parts: [], presets: {} } as unknown as ResolvedProduct,
      sketch: { target: 'elements/hero', targets: ['elements/hero'], variants: [] } as unknown as Sketch,
      warm,
    };

    await identicalRenderLines(options);
    await sameStateLines(options);

    expect(vi.mocked(createPartShooter)).toHaveBeenCalledTimes(1);
    expect(createPartShooter).toHaveBeenCalledWith(expect.objectContaining({ pagesPerBoot: 4 }));
  });
});
