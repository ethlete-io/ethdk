import { cpSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { identicalRenderLines } from './ready-shots';
import { designSketch } from './sketch-command';
import { renderIssuesOf } from './system/render-check';
import { StartHarnessServer } from './system/harness-server';
import { sketchRegionCheckOf } from './system/sketch/region-check';
import { DesignServer, DrawQueue, WarmDraw } from './warm-draw';

const weakStarted = vi.hoisted(() => ({ resolve: (): void => undefined }));

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./sketch-cases', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./sketch-cases')>()),
  missingCaseLines: vi.fn(async () => ({ refusals: [], orders: [], warnings: [] })),
}));

vi.mock('./ready-shots', () => {
  const weakCalled = new Promise<void>((resolve) => (weakStarted.resolve = resolve));
  const identicalRenderLines = vi.fn(async (): Promise<string[]> => {
    await Promise.race([
      weakCalled,
      new Promise((_, reject) => setTimeout(() => reject(new Error('weak-states waits for identical')), 2_000)),
    ]);

    return [];
  });

  return {
    aktuellPlaceholderWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenderLines,
    sketchRenderLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    sampleMarkDriftLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    stateInnerLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    interactionRepeatLines: vi.fn(async () => ({ refusals: [] as string[], warnings: [] as string[] })),
    interactionRoundLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    weakStateWarnings: vi.fn(async (): Promise<string[]> => {
      weakStarted.resolve();

      return [];
    }),
    identicalRenders: vi.fn(async (): Promise<{ variant: string; sibling: string | null; line: string }[]> => []),
    variantChangesShown: vi.fn(async () => [{ variant: 'a', changed: 1, change: 'variant a changes default' }]),
    variantsThatDoNotLoad: vi.fn(async (): Promise<string[]> => []),
    variantDeclaredActions: async () => undefined,
  };
});

vi.mock('./system/sketch/region-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/sketch/region-check')>()),
  sketchRegionCheckOf: vi.fn(async () => ({ findings: [], notes: [] })),
}));

vi.mock('./system/complete', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/complete')>()),
  addedUndeclaredControlsOf: vi.fn(async () => ({ findings: [] })),
  addedDemoBackdropsOf: vi.fn(async () => ({ findings: [] })),
}));

vi.mock('./system/sketch/viewed-shots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/sketch/viewed-shots')>()),
  unviewedShotLinesOf: vi.fn((): string[] => []),
}));

vi.mock('./system/render-check', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/render-check')>()),
  renderIssuesOf: vi.fn(async (): Promise<Awaited<ReturnType<typeof renderIssuesOf>>> => ({
    issues: [],
    warnings: [],
    grids: [],
    drawn: [],
  })),
}));

vi.mock('./system/read-open-points', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/read-open-points')>()),
  sketchOpenPointsOf: vi.fn(() => ({ added: [], inherited: [] })),
}));

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-ready-warm-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  return target;
};

describe('sketch ready in the resident', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('checks the regions on the watch-built harness and runs the picture checks together', async () => {
    const target = acme();
    const harness: StartHarnessServer = vi.fn();
    const warm: WarmDraw = {
      server: async () =>
        ({
          httpServer: { address: () => ({ port: 1 }) },
          ssrLoadModule: async () => ({ default: { states: { default: {}, empty: {} } } }),
        }) as unknown as DesignServer,
      queue: () => ({}) as DrawQueue,
      harness,
    };
    const write = (...argv: string[]) =>
      designSketch({ target, argv: [...argv, '--by', 'claude-opus-5-5'], invocation: 'et design', warm });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(await write('new', 'pages/home', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'default', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'empty', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('ready', 'pages/home', '--product', 'acme')).toBe(0);
    expect(vi.mocked(sketchRegionCheckOf)).toHaveBeenCalledWith(expect.objectContaining({ start: harness }));
  });

  it('starts the region check beside the picture checks, not after them', async () => {
    const target = acme();
    let regionStarted = (): void => undefined;
    const regionCalled = new Promise<void>((resolve) => (regionStarted = resolve));
    const write = (...argv: string[]) =>
      designSketch({ target, argv: [...argv, '--by', 'claude-opus-5-5'], invocation: 'et design' });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(sketchRegionCheckOf).mockImplementationOnce(async () => {
      regionStarted();

      return { findings: [], notes: [] };
    });
    vi.mocked(identicalRenderLines).mockImplementationOnce(async () => {
      await Promise.race([
        regionCalled,
        new Promise((_, reject) => setTimeout(() => reject(new Error('region check waits for identical')), 2_000)),
      ]);

      return [];
    });

    expect(await write('new', 'pages/home', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'default', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'empty', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('ready', 'pages/home', '--product', 'acme')).toBe(0);
  });

  it('does not inspect a target state the variant draws from the product markup and styles', async () => {
    const target = acme();
    const write = (...argv: string[]) =>
      designSketch({ target, argv: [...argv, '--by', 'claude-opus-5-5'], invocation: 'et design' });

    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(renderIssuesOf).mockClear();

    expect(await write('new', 'pages/home', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'default', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('migrate', 'pages/home', 'empty', 'checker', '--product', 'acme')).toBe(0);
    expect(await write('ready', 'pages/home', '--product', 'acme')).toBe(0);
    expect(vi.mocked(renderIssuesOf).mock.calls[0]?.[0].jobs).toEqual([
      expect.objectContaining({ unchanged: expect.objectContaining({ 'pages/home': ['default', 'empty'] }) }),
    ]);
  });
});
