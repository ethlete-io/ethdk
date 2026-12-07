import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import {
  aktuellPlaceholderWarnings,
  identicalRenderLines,
  restLikeStateWarnings,
  variantChangesShown,
  variantsThatDoNotLoad,
} from './ready-shots';
import { designSketch } from './sketch-command';
import { addedDemoBackdropsOf } from './system/complete';
import { renderIssuesOf } from './system/render-check';
import { WarmDraw } from './warm-draw';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', () => {
  const identicalRenderLines = vi.fn<(options: object) => Promise<string[]>>(async () => []);

  return {
    aktuellPlaceholderWarnings: vi.fn(async (): Promise<string[]> => []),
    restLikeStateWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenderLines,
    sketchRenderLines: vi.fn(async (options: object) => ({
      refusals: await identicalRenderLines(options),
      warnings: [],
    })),
    sampleMarkDriftLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    stateInnerLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    interactionRepeatLines: vi.fn(async () => ({ refusals: [] as string[], warnings: [] as string[] })),
    interactionRoundLines: vi.fn(async () => ({ refusals: [], warnings: [] })),
    weakStateWarnings: vi.fn(async (): Promise<string[]> => []),
    identicalRenders: vi.fn(async (): Promise<{ variant: string; sibling: string | null; line: string }[]> => []),
    variantChangesShown: vi.fn(async () => [{ variant: 'a', changed: 1, change: 'variant a changes default' }]),
    variantsThatDoNotLoad: vi.fn(async (): Promise<string[]> => []),
    variantDeclaredActions: async () => undefined,
  };
});

vi.mock('./system/complete', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/complete')>()),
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

const ID = 'components/button@alt';

const sketched = async () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-check-run-draw-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  const created = await designSketch({
    target,
    argv: [
      'new',
      'components/button',
      '--override',
      '--reason',
      'own look',
      '--variants',
      'a',
      '--name',
      'alt',
      '--round',
      'R',
      '--note',
      'n',
      '--product',
      'acme',
      '--by',
      'claude-opus-5-5',
    ],
    invocation: 'et design',
  });

  expect(created).toBe(0);

  const sketchFile = join(target, DESIGN_DIR, 'acme/sketches/components-button.alt/a/components/button/button.ts');

  writeFileSync(sketchFile, readFileSync(sketchFile, 'utf8').replace("note: '", "note: 'named "));

  return target;
};

const shotWarms = () => [
  ...vi.mocked(aktuellPlaceholderWarnings).mock.calls.map(([options]) => options.warm),
  ...vi.mocked(identicalRenderLines).mock.calls.map(([options]) => options.warm),
  ...vi.mocked(restLikeStateWarnings).mock.calls.map(([options]) => options.warm),
  ...vi.mocked(variantChangesShown).mock.calls.map(([options]) => options.warm),
  ...vi.mocked(addedDemoBackdropsOf).mock.calls.map(([options]) => options.warm),
];

describe('sketch check', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('shoots every ready phase on one per-run draw of the warm process, so a later phase reuses earlier shots', async () => {
    const target = await sketched();
    const warm: WarmDraw = { server: vi.fn(), queue: vi.fn() };

    vi.mocked(aktuellPlaceholderWarnings).mockClear();
    vi.mocked(identicalRenderLines).mockClear();
    vi.mocked(restLikeStateWarnings).mockClear();
    vi.mocked(variantChangesShown).mockClear();
    vi.mocked(addedDemoBackdropsOf).mockClear();
    vi.mocked(renderIssuesOf).mockClear();

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design', warm });

    const warms = shotWarms();

    expect(warms).toHaveLength(5);
    expect(new Set(warms).size).toBe(1);
    expect(warms[0]).toMatchObject({ server: warm.server, queue: warm.queue, perRun: true });
    expect(vi.mocked(renderIssuesOf).mock.calls[0]?.[0].warm).toBe(warm);
  });

  it('shares one run draw between the shot phases without a warm process', async () => {
    const target = await sketched();

    vi.mocked(aktuellPlaceholderWarnings).mockClear();
    vi.mocked(identicalRenderLines).mockClear();
    vi.mocked(restLikeStateWarnings).mockClear();
    vi.mocked(variantChangesShown).mockClear();
    vi.mocked(addedDemoBackdropsOf).mockClear();

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    const warms = shotWarms();

    expect(warms).toHaveLength(5);
    expect(new Set(warms).size).toBe(1);
    expect(warms[0]?.perRun).toBe(true);
  });

  it('compares the variants that draw when a variant has a problem that is not a type error', async () => {
    const target = await sketched();
    const sketchFile = join(target, DESIGN_DIR, 'acme/sketches/components-button.alt/a/components/button/button.ts');

    writeFileSync(
      sketchFile,
      readFileSync(sketchFile, 'utf8')
        .replace(/describe: \{[^}]*\}/, "describe: { rest: '' }")
        .replace("label: 'Play'", "label: 'Play from the beginning'"),
    );
    vi.mocked(identicalRenderLines).mockClear();
    vi.mocked(identicalRenderLines).mockResolvedValueOnce([
      'components/button variant c draws the same pixels as variant b',
    ]);

    const code = await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    expect(code).toBe(1);
    expect(identicalRenderLines).toHaveBeenCalledTimes(1);
  });

  it('still compares the variants that draw when another variant does not load', async () => {
    const target = await sketched();

    vi.mocked(identicalRenderLines).mockClear();
    vi.mocked(variantsThatDoNotLoad).mockResolvedValueOnce(['variant a failed to load']);
    vi.mocked(identicalRenderLines).mockResolvedValueOnce([
      'components/button variant c draws the same pixels as variant b',
    ]);

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    expect(identicalRenderLines).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalledWith(
      'ready will refuse: components/button variant c draws the same pixels as variant b',
    );
  });

  it('reads the render inspect cache on every check, so a second check of an unchanged variant draws nothing', async () => {
    const target = await sketched();

    vi.mocked(renderIssuesOf).mockClear();

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });
    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    const calls = vi.mocked(renderIssuesOf).mock.calls.map(([options]) => options.cached);

    expect(calls).toEqual([true, true]);
  });

  it('leaves out a render issue the rule baseline of the product lists, and prints its baseline line', async () => {
    const target = await sketched();
    const sketchFile = join(target, DESIGN_DIR, 'acme/sketches/components-button.alt/a/components/button/button.ts');

    writeFileSync(
      sketchFile,
      readFileSync(sketchFile, 'utf8').replace("label: 'Play'", "label: 'Play from the beginning'"),
    );

    const issue = {
      rule: 'SCROLLS',
      product: 'acme',
      part: 'components/button',
      state: 'default',
      size: 'phone',
      path: 'div.root',
      detail: 'scrolls',
      sketch: { target: 'components/button@alt', variant: 'a' },
    };
    const baseline = join(target, DESIGN_DIR, 'acme/rule-baseline.json');

    vi.mocked(renderIssuesOf).mockResolvedValue({ issues: [issue], warnings: [], grids: [], drawn: [] });

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain('SCROLLS');

    vi.mocked(console.error).mockClear();
    vi.mocked(console.log).mockClear();
    writeFileSync(
      baseline,
      JSON.stringify({ SCROLLS: { 'components/button: default at phone: div.root': { finding: 'F1', sketch: 'S1' } } }),
    );

    await designSketch({ target, argv: ['check', ID, '--product', 'acme'], invocation: 'et design' });

    expect(vi.mocked(console.error).mock.calls.flat().join('\n')).not.toContain('SCROLLS');
    expect(vi.mocked(console.log).mock.calls.flat().join('\n')).toContain('baselined: SCROLLS');
  });
});
