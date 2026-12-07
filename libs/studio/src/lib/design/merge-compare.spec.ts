import { cpSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { compareMerge, drawnPair, PictureOf } from './merge-compare';
import { looksTheSame } from './system/sketch/change-box';
import { comparePixelPair } from './system/sketch/pixel-pair';
import { encodePng } from './system/part-compare';
import { readConfig } from './design-config';
import { resolveProduct } from './system/resolve-product';
import { createSketch, Sketch, SketchTarget } from './system/sketch/sketch';

const acme = (target: string) => {
  const product = resolveProduct({
    target,
    name: 'acme',
    config: readConfig(target)?.products?.['acme'] ?? {},
  });

  return product;
};

const sketchOn = (layer: 'components' | 'pages', name: string, others: SketchTarget[] = [], sketchName?: string) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-compare-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  const product = acme(target);
  const sketch = createSketch({
    merge: 'override',
    product,
    sketch: { layer, name, sketch: sketchName },
    others,
    variants: ['a'],
  }) as Sketch;

  return { product, sketch };
};

const card = { parts: ['components/card'], x: 10, y: 20, width: 300, height: 120 };
const hero = { parts: ['elements/hero'], x: 0, y: 0, width: 390, height: 200 };

const pictureOf = vi.fn<PictureOf>(async ({ state, sketch }) => {
  if (state === 'broken') throw new Error('state "broken" failed');

  return {
    png: Buffer.from(state === 'default' && sketch ? 'after' : 'now'),
    marks: [hero, { ...card, height: sketch ? 140 : 120 }],
  };
});

const loadWith =
  (module: Record<string, unknown>) =>
  async ({ file }: { file: string }) =>
    file.endsWith('hero.ts')
      ? { default: { note: 'n', states: { default: {} }, widths: [320, 480], render: () => null } }
      : { default: { note: 'n', render: () => null, ...module } };

describe('compareMerge', () => {
  // The first pixel pair starts a worker that transpiles its sources through jiti: about 1 CPU-s with a cold
  // jiti cache, as on CI, beyond the 5-s test timeout on a loaded runner.
  beforeAll(() => comparePixelPair(Buffer.from('a'), Buffer.from('b')).catch(() => undefined), 60_000);

  it('draws an unsketched embedding page before and after a component change and reports its pixel change', async () => {
    const { product, sketch } = sketchOn('components', 'card');
    const drawn = vi.fn<PictureOf>(async ({ sketch: overlay }) => ({
      png: encodePng({ width: 1, height: 1, data: Buffer.from([overlay ? 255 : 0, 0, 0, 255]) }),
      marks: [card],
      source: 'drawn',
    }));

    expect(sketch.targets).toEqual(['components/card']);

    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf: drawn,
      load: loadWith({ states: { default: {} } }),
    });

    expect(drawn.mock.calls.map(([{ part, state, sketch: overlay }]) => ({ part, state, overlay }))).toEqual([
      { part: 'pages/home', state: 'default', overlay: null },
      { part: 'pages/home', state: 'default', overlay: { target: 'components/card', variant: 'a' } },
    ]);
    expect(compared.changed).toEqual([expect.objectContaining({ part: 'pages/home', state: 'default' })]);
    expect(compared.unchanged).toEqual([]);
  });

  it('splits the states of each user by whether a pixel changes, with the outlines of the target', async () => {
    const { product, sketch } = sketchOn('components', 'card');
    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams('surface=dark'),
      pictureOf,
      load: loadWith({ states: { default: {}, empty: {} } }),
    });

    expect(compared).toEqual({
      target: 'components/card',
      variant: 'a',
      changed: [
        {
          part: 'pages/home',
          state: 'default',
          preset: 'phone',
          outlines: {
            now: [{ x: 10, y: 20, width: 300, height: 120 }],
            merged: [{ x: 10, y: 20, width: 300, height: 140 }],
          },
        },
      ],
      unchanged: [
        {
          part: 'pages/home',
          state: 'empty',
          preset: 'phone',
          outlines: {
            now: [{ x: 10, y: 20, width: 300, height: 120 }],
            merged: [{ x: 10, y: 20, width: 300, height: 140 }],
          },
        },
      ],
    });
    expect(pictureOf).toHaveBeenCalledWith(
      expect.objectContaining({
        product: 'acme',
        part: 'pages/home',
        state: 'default',
        preset: 'phone',
        width: null,
        sketch: { target: 'components/card', variant: 'a' },
        interaction: null,
      }),
    );
    expect(pictureOf).toHaveBeenCalledWith(expect.objectContaining({ state: 'default', sketch: null }));
  });

  it('draws no state that renders to the same markup and styles with the variant merged', async () => {
    const { product, sketch } = sketchOn('components', 'card');
    const drawn = vi.fn<PictureOf>(pictureOf);
    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf: drawn,
      load: async ({ sketch: merged }) => ({
        default: {
          note: 'n',
          states: { default: { label: 'default' }, empty: { label: 'empty' } },
          render: ({ label }: { label: string }) => ({
            body: label === 'default' && merged ? '<b>moved</b>' : `<b>${label}</b>`,
            styles: 'b { color: red; }',
          }),
        },
      }),
    });

    expect(compared.changed.map((row) => row.state)).toEqual(['default']);
    expect(compared.unchanged.map((row) => row.state)).toEqual(['empty']);
    expect(drawn).not.toHaveBeenCalledWith(expect.objectContaining({ state: 'empty' }));
    expect(drawn).toHaveBeenCalledWith(expect.objectContaining({ state: 'default' }));
  });

  it('outlines the part of an edit sketch, whose name is not a part key', async () => {
    const { product, sketch } = sketchOn('components', 'card', [], 'edit');
    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf,
      load: loadWith({ states: { default: {} } }),
    });

    expect(sketch.target).toBe('components/card@edit');
    expect(compared.changed[0]?.outlines).toEqual({
      now: [{ x: 10, y: 20, width: 300, height: 120 }],
      merged: [{ x: 10, y: 20, width: 300, height: 140 }],
    });
  });

  it('draws each sketched element and page itself, for a sketch with several targets', async () => {
    const { product, sketch } = sketchOn('pages', 'home', [{ layer: 'elements', name: 'hero' }]);
    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf,
      load: loadWith({ states: { default: {}, empty: {} } }),
    });

    expect(compared.changed.map(({ part, state }) => `${part} ${state}`)).toEqual([
      'elements/hero default',
      'pages/home default',
    ]);
    expect(compared.unchanged.map(({ part, state }) => `${part} ${state}`)).toEqual(['pages/home empty']);
  });

  it('draws a state only the variant or only the product has on that side alone, as a change', async () => {
    const { product, sketch } = sketchOn('pages', 'home');
    const drawnSides = vi.fn<PictureOf>(async ({ state, sketch: drawn }) => {
      if ((state === 'added' && !drawn) || (state === 'removed' && drawn)) throw new Error(`no state "${state}"`);

      return { png: Buffer.from('same'), marks: [] };
    });
    const compared = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf: drawnSides,
      load: async ({ sketch: drawn }) => ({
        default: {
          note: 'n',
          render: () => null,
          states: drawn ? { default: {}, added: {} } : { default: {}, removed: {} },
        },
      }),
    });

    expect(compared.changed).toEqual([
      { part: 'pages/home', state: 'removed', preset: 'phone', missing: 'merged', outlines: { now: [], merged: [] } },
      { part: 'pages/home', state: 'added', preset: 'phone', missing: 'now', outlines: { now: [], merged: [] } },
    ]);
    expect(compared.unchanged.map(({ state }) => state)).toEqual(['default']);
  });

  it('draws a page at the asked preset and a part with widths at the asked width, else at their first', async () => {
    const { product, sketch } = sketchOn('components', 'button');
    const compareAt = (size: string) =>
      compareMerge({
        product,
        sketch,
        variant: 'a',
        size,
        params: new URLSearchParams(),
        pictureOf,
        load: loadWith({ states: { empty: {} } }),
      });
    const sizesOf = (compared: Awaited<ReturnType<typeof compareMerge>>) =>
      [...compared.changed, ...compared.unchanged].map(({ part, preset, width }) => ({ part, preset, width }));

    expect(sizesOf(await compareAt('480'))).toEqual([
      { part: 'elements/hero', preset: undefined, width: 480 },
      { part: 'pages/home', preset: 'phone', width: undefined },
    ]);
    expect(sizesOf(await compareAt('desktop'))).toEqual([
      { part: 'elements/hero', preset: undefined, width: 320 },
      { part: 'pages/home', preset: 'desktop', width: undefined },
    ]);
  });

  it('counts a state that fails to draw, or a part that fails to load, as changed and says why', async () => {
    const { product, sketch } = sketchOn('components', 'card');
    const broken = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf,
      load: loadWith({ states: { broken: {} } }),
    });
    const unreadable = await compareMerge({
      product,
      sketch,
      variant: 'a',
      size: null,
      params: new URLSearchParams(),
      pictureOf,
      load: async () => {
        throw new Error('syntax error');
      },
    });

    expect(broken.changed).toEqual([
      expect.objectContaining({ part: 'pages/home', state: 'broken', error: 'state "broken" failed' }),
    ]);
    expect(unreadable).toMatchObject({
      changed: [{ part: 'pages/home', state: '', error: 'syntax error' }],
      unchanged: [],
    });
  });
});

const pillOf = (options: { edge: number; width?: number }) => {
  const width = options.width ?? 12;
  const height = 6;
  const data = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const corner = (x === 0 || x === width - 1) && (y === 0 || y === height - 1);
      const value = corner ? options.edge : 200;

      data.fill(value, at, at + 3);
      data[at + 3] = 255;
    }

  return encodePng({ width, height, data });
};

describe('looksTheSame', () => {
  it('takes an anti-alias shift of up to 8 of 255 on a rounded border for the same picture', () => {
    expect(looksTheSame(pillOf({ edge: 120 }), pillOf({ edge: 128 }))).toBe(true);
  });

  it('takes a shift over 8, or another size, for a change', () => {
    expect(looksTheSame(pillOf({ edge: 120 }), pillOf({ edge: 129 }))).toBe(false);
    expect(looksTheSame(pillOf({ edge: 120 }), pillOf({ edge: 120, width: 13 }))).toBe(false);
  });

  it('compares a picture that does not decode byte for byte', () => {
    expect(looksTheSame(Buffer.from('now'), Buffer.from('now'))).toBe(true);
    expect(looksTheSame(Buffer.from('now'), Buffer.from('after'))).toBe(false);
  });

  it('lets drawnPair call an anti-alias shift no change', async () => {
    const draw = async (sketch: unknown) => ({ png: pillOf({ edge: sketch ? 126 : 120 }), marks: [] });

    expect((await drawnPair(draw, { target: 'elements/pill', variant: 'a' })).same).toBe(true);
  });

  it('takes a differing pair drawn fresh as the result, with no second draw', async () => {
    const draw = vi.fn(async (sketch: unknown) => ({
      png: Buffer.from(sketch ? 'after' : 'now'),
      marks: [],
      source: 'drawn' as const,
    }));

    expect((await drawnPair(draw, { target: 'elements/pill', variant: 'a' })).same).toBe(false);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('takes a kept picture drawn after the pair was asked as fresh, with no second draw', async () => {
    const draw = vi.fn(async (sketch: unknown) => ({
      png: Buffer.from(sketch ? 'after' : 'now'),
      marks: [],
      source: sketch ? ('drawn' as const) : ('memory' as const),
      drawnAt: performance.now(),
    }));

    expect((await drawnPair(draw, { target: 'elements/pill', variant: 'a' })).same).toBe(false);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  // Compare draws a fresh second pair only when the first pair came from the cache.
  it('draws only the cached picture of a differing pair fresh, and the fresh pair decides', async () => {
    const draw = vi.fn(async (sketch: unknown, fresh: boolean) =>
      fresh
        ? { png: Buffer.from('same'), marks: [], source: 'drawn' as const }
        : {
            png: Buffer.from(sketch ? 'same' : 'stale'),
            marks: [],
            source: sketch ? ('drawn' as const) : ('disk' as const),
          },
    );

    expect((await drawnPair(draw, { target: 'elements/pill', variant: 'a' })).same).toBe(true);
    expect(draw.mock.calls.map(([sketch, fresh]) => [sketch === null, fresh])).toEqual([
      [true, false],
      [false, false],
      [true, true],
    ]);
  });

  it('compares a pair off the calling thread, so a timer due meanwhile runs before the result', async () => {
    const noiseOf = (seed: number) => {
      const data = Buffer.alloc(1200 * 1200 * 4);

      for (let at = 0; at < data.length; at++) data[at] = (at * seed) % 251;

      return encodePng({ width: 1200, height: 1200, data });
    };
    const now = noiseOf(7);
    const after = noiseOf(13);
    const draw = async (sketch: unknown) => ({ png: sketch ? after : now, marks: [], source: 'drawn' as const });
    const order: string[] = [];

    setTimeout(() => order.push('timer'), 0);
    const pair = await drawnPair(draw, { target: 'elements/pill', variant: 'a' });

    order.push('compared');

    expect(pair.same).toBe(false);
    expect(pair.change?.box).toEqual({ x: 0, y: 0, width: 1200, height: 1200 });
    expect(order).toEqual(['timer', 'compared']);
  });
});
