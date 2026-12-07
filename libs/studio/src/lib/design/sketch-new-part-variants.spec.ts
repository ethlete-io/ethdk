import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { designSketch } from './sketch-command';
import { renderIssuesOf } from './system/render-check';
import { findSketch, writeSketchFile } from './system/sketch/sketch';

vi.mock('./same-states', () => ({ sameStateLines: vi.fn(async () => ({ refusals: [], warnings: [] })) }));

vi.mock('./ready-shots', () => {
  const identicalRenderLines = vi.fn<(options: object) => Promise<string[]>>(async () => []);

  return {
    aktuellPlaceholderWarnings: vi.fn(async (): Promise<string[]> => []),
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
  const target = mkdtempSync(join(tmpdir(), 'cli-design-new-part-variants-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  return target;
};

const output = () => {
  const lines: string[] = [];
  const push = (line: unknown) => void lines.push(String(line));

  vi.spyOn(console, 'log').mockImplementation(push);
  vi.spyOn(console, 'error').mockImplementation(push);
  vi.spyOn(console, 'warn').mockImplementation(push);

  return lines;
};

const sketch = (target: string, ...argv: string[]) =>
  designSketch({ target, argv: [...argv, '--product', 'acme', '--by', 'claude-opus-5-5'], invocation: 'et design' });

const open = (target: string, part: string, variants: string, ...extra: string[]) =>
  sketch(
    target,
    'new',
    part,
    '--variants',
    variants,
    '--round',
    'R',
    '--note',
    'n',
    ...(extra.includes('--override') ? [] : ['--product-only', '--reason', 'own look']),
    ...extra,
  );

const found = (target: string, name: string) => {
  const sketchFile = findSketch({
    productDir: join(target, DESIGN_DIR, 'acme'),
    product: 'acme',
    sketch: { layer: 'components', name },
  });

  return typeof sketchFile === 'object' ? sketchFile : null;
};

describe('a new part sketch offers alternatives', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuses sketch new with one variant for a new part', async () => {
    const target = acme();
    const lines = output();

    expect(await open(target, 'components/tag', 'a')).toBe(1);
    expect(lines.at(-1)).toBe(
      'components/tag: a new part opens with an exploration round of 3 clearly different directions, each with its cost - one variant is only for a change to a merged part',
    );
    expect(found(target, 'tag')).toBeNull();
  });

  it('opens a new part with two variants', async () => {
    const target = acme();

    output();

    expect(await open(target, 'components/tag', 'a,b')).toBe(0);
    expect(found(target, 'tag')?.variants).toEqual(['a', 'b']);
  });

  it('keeps one variant for a sketch of a merged part', async () => {
    const target = acme();

    output();

    expect(await open(target, 'components/button', 'a', '--override', '--reason', 'own look', '--ready')).toBe(0);
    expect(found(target, 'button')?.status).toBe('ready');
  });

  it('refuses ready on a new part with one live variant', async () => {
    const target = acme();
    const lines = output();

    expect(await open(target, 'components/tag', 'a,b')).toBe(0);

    const opened = found(target, 'tag');

    if (!opened) throw new Error('no sketch');

    writeSketchFile(
      { ...opened, rejections: { b: [{ by: 'designer', decidedAt: new Date().toISOString() }] } },
      { base: opened, sets: ['rejections'] },
    );

    expect(await sketch(target, 'ready', 'components/tag')).toBe(1);
    expect(lines.at(-1)).toBe(
      'components/tag holds 1 live (a): a new part opens with an exploration round of 3 clearly different directions, each with its cost - one variant is only for a change to a merged part - add the rest with sketch variant',
    );
    expect(found(target, 'tag')?.status).toBe('in progress');
  });

  it('readies a new part with three live directions', async () => {
    const target = acme();

    const lines = output();

    expect(await open(target, 'components/tag', 'a,b,c')).toBe(0);

    for (const variant of ['a', 'b', 'c']) {
      const file = join(target, DESIGN_DIR, `acme/sketches/components-tag/${variant}/components/tag/tag.ts`);

      writeFileSync(
        file,
        readFileSync(file, 'utf8').replace("describe: { default: '' }", "describe: { default: 'at rest' }"),
      );
    }

    expect(await sketch(target, 'ready', 'components/tag'), lines.join('\n')).toBe(0);
    expect(found(target, 'tag')?.status).toBe('ready');
  });
});
