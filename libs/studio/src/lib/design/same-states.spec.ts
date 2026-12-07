import { cpSync, mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { readConfig } from './design-config';
import { PictureOf } from './merge-compare';
import { sameStateFindingsOf } from './same-states';
import { resolveProduct } from './system/resolve-product';
import { createSketch, Sketch } from './system/sketch/sketch';
import { SketchPartLoader } from './system/sketch/unchanged-states';

const buttonSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-same-states-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['b'] }) as Sketch;

  return { product, sketch };
};

const loadOf =
  (names: string[], grid?: Record<string, Record<string, string>>): SketchPartLoader =>
  async () => ({
    default: { states: Object.fromEntries(names.map((name) => [name, {}])), ...(grid ? { grid: { rows: grid } } : {}) },
  });

const shotsOf =
  (folder: string): PictureOf =>
  async ({ state }) => ({ png: readFileSync(resolve(__dirname, '__fixtures__', folder, `${state}.png`)), marks: [] });

// The shots of client run 2026-11-29-0107: variant b's danger-active tints danger by up to 9 of 255.
const clientRun = shotsOf('same-states');

// The real SDK table of product sdk, shot by `design shot components/table --product sdk` (label strip cut off).
const sdkTable = shotsOf('same-states-table');

const TABLE_GRID = {
  'sort-header': { rest: 'sort-header', hover: 'sort-header-hover' },
  'select-checkbox': {
    rest: 'select-checkbox',
    hover: 'select-checkbox-hover',
    'focus-visible': 'select-checkbox-focus-visible',
  },
};

const sameStateLinesOf = async (options: Parameters<typeof sameStateFindingsOf>[0]) =>
  (await sameStateFindingsOf(options)).map(({ line }) => line);

describe('sameStateLinesOf', () => {
  it('passes the 8% row hover and active tints of the real SDK table, which stay under 12 of 255', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf(['rest', 'row-hover', 'row-active']),
      pictureOf: sdkTable,
    });

    expect(lines).toEqual([]);
  });

  it('passes the danger-active tint of the client run, a colour change its CSS draws', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf(['danger', 'danger-hover', 'danger-active']),
      pictureOf: clientRun,
    });

    expect(lines).toEqual([]);
  });

  it('refuses two interaction states of the real SDK table that draw the same pixels', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf(['select-checkbox-hover', 'select-checkbox-focus-visible'], TABLE_GRID),
      pictureOf: sdkTable,
    });

    expect(lines).toEqual([
      'elements/hero b: elements/hero select-checkbox-hover draws the same as select-checkbox-focus-visible in every ' +
        'frame - give one a change the user sees, or drop it',
    ]);
  });

  it('refuses two plain states of the real SDK table that draw the same pixels', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf(['rest', 'sort-header']),
      pictureOf: sdkTable,
    });

    expect(lines).toEqual([
      'elements/hero b: elements/hero rest draws the same as sort-header in every frame - give one a change the user ' +
        'sees, or drop it',
    ]);
  });

  it('passes the rest cell of a grid row that draws like a state outside that row', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf(['rest', 'sort-header', 'select-checkbox', 'selection-none'], TABLE_GRID),
      pictureOf: sdkTable,
    });

    expect(lines).toEqual([]);
  });

  it('stays silent when every state draws its own picture', async () => {
    const { product, sketch } = buttonSketch();

    expect(
      await sameStateLinesOf({ product, sketch, load: loadOf(['danger', 'danger-hover']), pictureOf: clientRun }),
    ).toEqual([]);
  });

  it('draws later widths only for pairs that still match', async () => {
    const { product, sketch } = buttonSketch();
    const states = { rest: {}, 'sort-header': {}, 'row-hover': {} };
    const load: SketchPartLoader = async () => ({
      default: { states, widths: [300, 600, 900] },
    });
    const pictureOf = vi.fn<PictureOf>((address) => {
      const changesAtWidth = address.state === 'sort-header' && address.width === 600;

      return sdkTable({ ...address, state: changesAtWidth ? 'row-hover' : address.state });
    });

    expect(await sameStateLinesOf({ product, sketch, load, pictureOf })).toEqual([]);
    expect(pictureOf.mock.calls.map(([{ state, width }]) => [state, width])).toEqual([
      ['rest', 300],
      ['sort-header', 300],
      ['row-hover', 300],
      ['rest', 600],
      ['sort-header', 600],
    ]);
  });
});
