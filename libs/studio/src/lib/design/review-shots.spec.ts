import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { DesignConfig } from './design-config';
import { reviewShotsOf } from './review-shots';
import { ResolvedProduct } from './system/resolve-product';
import { variantShotAsksOf } from './system/sketch/fresh-review';
import { Sketch } from './system/sketch/sketch';

const MERGED_PAGE = [
  'page-sketch',
  'page-100',
  'zoomed-page',
  'drawing',
  'drawing-empty',
  'paused',
  'failed',
  'new-part',
  'narrow-part',
  'sticky-names',
  'comparing',
  'comparing-narrow',
  'no-sketches',
  'list-error',
  'compare-pending',
  'compare-answered',
  'neighbourhood',
  'added-state',
  'narrow-wide-state',
  'panned-zoomed',
  'merge-error',
  'below-fit',
  'far-out',
  'narrow-below-fit',
  'narrow-far-out',
  'unchanged',
  'unchanged-open',
  'all-unchanged',
  'unchanged-matrix',
  'unchanged-matrix-open',
  'port-round',
  'agent-failed',
  'sketch-only-points',
  'sketch-only-points-open',
  'edit-sketch',
  'change-crop',
  'change-crop-whole',
  'many-states-wrap',
  'farn-page',
  'farn-page-narrow',
  'multi-part',
  'multi-part-many',
  'comments',
  'comments-mode',
  'comments-draft',
  'merge-confirm',
  'discard-confirm',
  'live',
];
const MERGED_HEAD = ['plain', 'agent', 'edit', 'error', 'comments-retry', 'paused', 'rounds'];
const WORKED = ['worked', 'worked-findings', 'worked-switches', 'worked-pin'];
const STATES: Record<string, string[]> = {
  'merged/pages/sketches/sketches.ts': MERGED_PAGE,
  'sketch/pages/sketches/sketches.ts': [...MERGED_PAGE, ...WORKED],
  'merged/components/sketch-head/sketch-head.ts': MERGED_HEAD,
  'sketch/components/sketch-head/sketch-head.ts': [
    ...MERGED_HEAD.slice(0, 6),
    'worked',
    'worked-findings',
    'worked-switches',
    'rounds',
  ],
};

const shot = vi.hoisted(() =>
  vi.fn<(ask: { part: string; state: string }) => Promise<{ png: Buffer; ground: null }>>(async () => ({
    png: Buffer.from(''),
    ground: null,
  })),
);

vi.mock('./warm-draw', () => ({
  drawingOn: (_: unknown, draw: (drawing: unknown) => unknown) =>
    draw({ server: { ssrLoadModule: async () => ({}) }, base: '', queue: null }),
}));
vi.mock('./ready-shots', () => ({ shooterOf: () => ({ pictureOf: shot }) }));
vi.mock('./system/part-compare', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/part-compare')>()),
  onGroundOf: (png: Buffer) => png,
}));
vi.mock('./system/sketch/overlay', () => ({
  overlaySketch: ({ product }: { product: ResolvedProduct }) => ({
    ...product,
    parts: product.parts.map((part) => ({ ...part, file: part.file.replace('merged/', 'sketch/') })),
  }),
}));
vi.mock('./system/list-system', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./system/list-system')>()),
  readPartModule: async ({ part }: { part: { file: string } }) => ({ states: STATES[part.file], interactions: [] }),
}));

const product = {
  name: 'studio',
  presets: { desktop: {} },
  parts: [
    { layer: 'pages', name: 'sketches', file: 'merged/pages/sketches/sketches.ts' },
    { layer: 'components', name: 'sketch-head', file: 'merged/components/sketch-head/sketch-head.ts' },
  ],
} as unknown as ResolvedProduct;

const layoutCall3 = {
  target: 'pages/sketches',
  targets: ['pages/sketches', 'components/sketch-head'],
  layer: 'pages',
  name: 'sketches',
  variants: ['a'],
  rounds: [{ key: 'r1', title: 'Layout-Call 3 · Ablauf auf der heutigen Ansicht' }],
  variantInfo: { a: { round: 'r1' } },
  cases: WORKED,
} as unknown as Sketch;

describe('the shots the fresh reviewer gets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'review-shots-'));

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("show the states layout call 3 drew, not the page's first states it left alone", async () => {
    const shots = await reviewShotsOf({
      target: dir,
      config: {} as DesignConfig,
      product,
      sketch: layoutCall3,
      dir,
      asks: variantShotAsksOf(layoutCall3),
    });

    expect(shot.mock.calls.map(([ask]) => `${ask.part} ${ask.state}`)).toEqual([
      'pages/sketches worked',
      'pages/sketches worked-findings',
      'pages/sketches worked-switches',
      'pages/sketches worked-pin',
      'components/sketch-head worked',
      'components/sketch-head worked-findings',
      'components/sketch-head worked-switches',
    ]);
    expect(Array.isArray(shots) && shots.map((entry) => entry.label)).toContain(
      'variant a pages/sketches, state worked-switches',
    );
  });
});
