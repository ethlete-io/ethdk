import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { shootLiveStates } from './live-compare';
import { ResolvedProduct } from './resolve-product';

const runs = vi.hoisted(() => ({ started: [] as (() => void)[] }));

vi.mock('../browser', () => ({ chromiumOf: vi.fn(async () => ({ chromium: {}, from: 'test' })) }));

vi.mock('../serve', () => ({
  createDesignServer: vi.fn(async () => ({
    listen: async () => undefined,
    close: async () => undefined,
    httpServer: { address: () => ({ port: 1 }) },
    ssrLoadModule: async () => ({ default: { states: { one: {}, two: {} } } }),
    shotStore: () => undefined,
  })),
}));

vi.mock('../shot', () => ({
  createPartShooter: vi.fn(() => ({
    pictureOf: async () => ({ png: Buffer.from('design'), markup: '', marks: [] }),
    close: async () => undefined,
  })),
}));

vi.mock('./system-modules', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system-modules')>()),
  createSystemModules: vi.fn(() => ({})),
}));

vi.mock('../thumb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../thumb')>()),
  createDrawQueue: vi.fn(() => ({
    run: () =>
      new Promise<Buffer>((resolve) => {
        runs.started.push(() => resolve(Buffer.from('app')));

        if (runs.started.length === 2) runs.started.forEach((release) => release());
      }),
    close: async () => undefined,
  })),
}));

const appWithLiveSpec = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-live-states-together-'));

  mkdirSync(join(target, 'app'), { recursive: true });
  writeFileSync(
    join(target, 'app/live.json'),
    JSON.stringify({
      host: 'app-shell',
      pages: { 'pages/home': { states: { one: { design: 'one' }, two: { design: 'two' } } } },
    }),
  );

  return target;
};

describe('shootLiveStates', () => {
  it('shoots the live states of a page together, not one after the other', async () => {
    const target = appWithLiveSpec();
    const product = {
      name: 'acme',
      dir: join(target, 'design/acme'),
      parts: [],
      presets: { desktop: { width: 1440, height: 900 } },
      config: { harness: { app: 'app', map: 'app/map.ts', live: 'app/live.json' } },
    } as unknown as ResolvedProduct;
    const shot = await Promise.race([
      shootLiveStates({ target, config: {}, product, part: 'pages/home', url: 'http://app', only: null, sketch: null }),
      new Promise<string>((resolve) => setTimeout(() => resolve('the second state waits for the first'), 2_000)),
    ]);

    expect(typeof shot === 'string' ? shot : shot.shots.map((entry) => entry.state)).toEqual(['one', 'two']);
  });
});
