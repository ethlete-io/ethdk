import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { reviewShotsOf } from './review-shots';
import { designSketch } from './sketch-command';
import { renderIssuesOf } from './system/render-check';
import { ReviewerCommand, ReviewShotAsk } from './system/sketch/fresh-review';
import { ReviewVerdict } from './system/sketch/fresh-review-record';
import { findSketch } from './system/sketch/sketch';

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
  const target = mkdtempSync(join(tmpdir(), 'cli-design-fresh-review-'));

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
const found = (target: string) => {
  const sketchFile = findSketch({
    productDir: join(target, DESIGN_DIR, 'acme'),
    product: 'acme',
    sketch: { layer: 'components', name: 'tag' },
  });

  return typeof sketchFile === 'object' ? sketchFile : null;
};

const opened = async (target: string) => {
  expect(await open(target, 'components/tag', 'a,b,c')).toBe(0);

  for (const variant of ['a', 'b', 'c']) {
    const file = join(target, DESIGN_DIR, `acme/sketches/components-tag/${variant}/components/tag/tag.ts`);

    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace("describe: { default: '' }", "describe: { default: 'at rest' }"),
    );
  }
};

const passing: ReviewVerdict = {
  elements: [
    { variant: 'a', element: 'label', job: 'names the tag', follows: 'components/button' },
    { variant: 'b', element: 'pill', job: 'names the tag in a pill', follows: null },
    { variant: 'c', element: 'badge', job: 'names the tag in a corner badge', follows: null },
  ],
  fits: true,
  fit: 'sits beside the home page',
  differs: 'a is a flat label, b a filled pill with an icon',
  trivial: false,
};

const reviewer = (answer: ReviewVerdict | Partial<Awaited<ReturnType<ReviewerCommand>>>) => {
  const command = vi.fn<ReviewerCommand>(async () =>
    'elements' in answer
      ? { code: 0, stdout: JSON.stringify({ structured_output: answer }), stderr: '', timedOut: false }
      : { code: 0, stdout: '', stderr: '', timedOut: false, ...answer },
  );
  const asked: ReviewShotAsk[][] = [];
  const shoot: typeof reviewShotsOf = async (options) => {
    asked.push(options.asks);

    return options.asks.map((ask, index) => ({ file: `${index}.png`, label: ask.label }));
  };

  return { command, shoot, asked };
};

const ready = (target: string, tools: ReturnType<typeof reviewer>) =>
  designSketch({
    target,
    argv: ['ready', 'components/tag', '--product', 'acme', '--by', 'claude-opus-5-5'],
    invocation: 'et design',
    review: { command: tools.command, shoot: tools.shoot },
  });

describe('sketch ready hands the sketch to a fresh reviewer', { timeout: 120_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  const refuses = async (answer: Parameters<typeof reviewer>[0], line: string) => {
    const target = acme();
    const lines = output();
    const tools = reviewer(answer);

    await opened(target);

    expect(await ready(target, tools), lines.join('\n')).toBe(1);
    expect(lines.join('\n')).toContain(line);
    expect(found(target)?.status).not.toBe('ready');
    expect(found(target)?.freshReview).toMatchObject({ by: 'claude-opus-5-5', reviewer: 'opus', context: 'parts' });
    expect(found(target)?.freshReview?.refusals.join('\n')).toContain(line);

    return lines.join('\n');
  };

  it('refuses an element without a job', async () => {
    const out = await refuses(
      { ...passing, elements: [...passing.elements, { variant: 'b', element: 'dot', job: 'none', follows: null }] },
      'components/tag variant b: dot has no job',
    );

    expect(out).toContain('components/tag fails its fresh review (1 reason above) - fix it before ready');
  });

  it('refuses an element that follows a part the product lacks', () =>
    refuses(
      { ...passing, elements: [{ variant: 'a', element: 'chip', job: 'names the tag', follows: 'components/chip' }] },
      'follows components/chip, a part acme lacks',
    ));

  it('refuses a sketch that does not fit next to the existing screens', () =>
    refuses(
      { ...passing, fits: false, fit: 'its type is twice the size of home' },
      'does not fit next to the existing screens: its type is twice',
    ));

  it('refuses variants that differ only trivially, with the one variants-alike verdict', async () => {
    const out = await refuses(
      { ...passing, trivial: true, differs: 'b only swaps the colour' },
      'differ only trivially: b only swaps the colour',
    );

    expect(out).toContain('components/tag draws variants alike - fix them before ready');
  });

  it('refuses when the reviewer fails', () =>
    refuses({ code: 1, stderr: 'no credits' }, 'was not reviewed: the reviewer exited with 1: no credits'));

  it('refuses when the reviewer times out', () =>
    refuses({ code: null, timedOut: true }, 'was not reviewed: the reviewer timed out'));

  it('readies a sketch the reviewer passes and shows it the merged parts', async () => {
    const target = acme();
    const lines = output();
    const tools = reviewer(passing);

    await opened(target);

    expect(await ready(target, tools), lines.join('\n')).toBe(0);
    expect(found(target)?.status).toBe('ready');
    expect(found(target)?.freshReview).toMatchObject({ context: 'parts', refusals: [], verdict: passing });
    expect(tools.asked[0]?.map((ask) => ask.label)).toEqual(
      expect.arrayContaining(['variant a', 'variant b', 'merged pages/home']),
    );
  });

  it('reviews a fresh product with no other screens on the brief alone', async () => {
    const target = acme();
    const lines = output();
    const tools = reviewer({ ...passing, fits: false, fit: 'nothing to compare' });

    for (const layer of ['components', 'elements', 'pages', 'foundations'])
      rmSync(join(target, DESIGN_DIR, 'acme', layer), { recursive: true, force: true });

    await opened(target);

    expect(await ready(target, tools), lines.join('\n')).toBe(0);
    expect(found(target)?.freshReview).toMatchObject({ context: 'brief', refusals: [] });
    expect(tools.asked[0]?.map((ask) => ask.label)).toEqual(['variant a', 'variant b', 'variant c']);
    expect(tools.command.mock.calls[0]?.[0].prompt).toContain('The product has no other screens yet');
  });
});
