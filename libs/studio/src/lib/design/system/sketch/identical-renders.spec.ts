import { cpSync, mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it, vi } from 'vitest';
import { PictureOf } from '../../merge-compare';
import { BoxOf } from '../../variant-diff';
import { readConfig } from '../../design-config';
import { DRAWS_AT_ONCE } from '../../thumb';
import { decodePng, encodePng, onGroundOf } from '../part-compare';
import { resolveProduct } from '../resolve-product';
import { editHoldsOf } from './edit-sketch';
import { identicalRenderLinesOf, identicalRendersOf, sketchRendersOf } from './identical-renders';
import { createSketch, Sketch } from './sketch';
import { SketchPartLoader } from './unchanged-states';

const acme = (variants: string[], name?: string) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-identical-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({
    product,
    sketch: { layer: 'elements', name: 'hero', sketch: name },
    variants,
  }) as Sketch;

  return { product, sketch };
};

const load: SketchPartLoader = async () => ({
  default: { note: 'n', states: { default: {}, hover: {} }, render: () => ({ body: '', styles: '' }) },
});

const drawing =
  (pixels: Record<string, Record<string, number>>): PictureOf =>
  async ({ sketch, state }) => ({
    png: Buffer.from([pixels[sketch?.variant ?? 'now']?.[state] ?? 0]),
    marks: [],
  });

const boxOf: BoxOf = async (before, after) =>
  before[0] === after[0] && before.length > 0 === after.length > 0 ? [] : [{ x: 0, y: 0, width: 1, height: 1 }];

describe('identicalRenderLinesOf', () => {
  it('names a variant that draws like another one in every state', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({
      now: { default: 0, hover: 0 },
      a: { default: 1, hover: 2 },
      b: { default: 1, hover: 2 },
    });

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero variant b draws the same pixels as variant a in every state (default, hover) - it adds nothing visible: redraw it',
    ]);
  });

  it('accepts variants that differ in one state', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({
      now: { default: 0, hover: 0 },
      a: { default: 1, hover: 2 },
      b: { default: 3, hover: 2 },
    });

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([]);
  });

  it('names every variant when all of them draw like the product', async () => {
    const { product, sketch } = acme(['a', 'b', 'c']);
    const pictureOf = drawing({});

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero variant a draws the same pixels as Aktuell in every state (default, hover) - it adds nothing visible: redraw it',
      'elements/hero variant b draws the same pixels as variant a in every state (default, hover) - it adds nothing visible: redraw it',
      'elements/hero variant c draws the same pixels as variant a in every state (default, hover) - it adds nothing visible: redraw it',
    ]);
  });

  it('names a variant that draws like the product while another one differs', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({ a: { default: 1 } });

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero variant b draws the same pixels as Aktuell in every state (default, hover) - it adds nothing visible: redraw it',
    ]);
  });

  it('names a variant whose first changed state draws like the first changed state of an earlier variant', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({ a: { default: 1, hover: 2 }, b: { default: 1, hover: 3 } });

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero variant b first changes default, which draws the same pixels as variant a draws at its first change default, so the Studio sketch view shows identical frames - redraw it',
    ]);
  });

  it('accepts the variant once a state that draws differently is its first changed state', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({ a: { default: 1, hover: 2 }, b: { default: 1, hover: 3 } });
    const reordered: SketchPartLoader = async ({ sketch: drawn }) => ({
      default: {
        note: 'n',
        states: drawn?.variant === 'b' ? { hover: {}, default: {} } : { default: {}, hover: {} },
        render: () => ({ body: '', styles: '' }),
      },
    });

    expect(await identicalRenderLinesOf({ product, sketch, load: reordered, pictureOf, boxOf })).toEqual([]);
  });

  it('compares a variant at its first changed state, not at a state it draws like the product', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf = drawing({ a: { default: 1, hover: 2 }, b: { hover: 1 } });

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero variant b first changes hover, which draws the same pixels as variant a draws at its first change default, so the Studio sketch view shows identical frames - redraw it',
    ]);
  });

  it('accepts a lone variant that draws its first state like the product and changes another one', async () => {
    const { product, sketch } = acme(['a']);

    expect(
      await identicalRenderLinesOf({ product, sketch, load, pictureOf: drawing({ a: { hover: 1 } }), boxOf }),
    ).toEqual([]);
  });

  it('loads a lone variant without shooting it or loading the merged part', async () => {
    const { product, sketch } = acme(['a']);
    const pictureOf = vi.fn(drawing({}));
    const loadPart = vi.fn(load);

    expect(await identicalRenderLinesOf({ product, sketch, load: loadPart, pictureOf, boxOf })).toEqual([]);
    expect(loadPart).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ sketch: { target: sketch.target, variant: 'a' } }),
    );
    expect(pictureOf).not.toHaveBeenCalled();
  });

  it('still shoots a lone variant for the look-alike warnings', async () => {
    const { product, sketch } = acme(['a']);
    const pictureOf = vi.fn(drawing({}));

    await sketchRendersOf({ product, sketch, load, pictureOf, boxOf, lookAlike: true });

    expect(pictureOf).toHaveBeenCalled();
  });

  it('reports the load error of a lone variant', async () => {
    const { product, sketch } = acme(['a']);
    const loadPart = async () => {
      throw new Error('boom');
    };

    expect(await identicalRenderLinesOf({ product, sketch, load: loadPart, pictureOf: drawing({}), boxOf })).toEqual([
      'elements/hero variant a was not compared: it failed to load (boom)',
    ]);
  });

  it('skips a rejected variant', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const rejected: Sketch = { ...sketch, rejections: { b: [{ by: 'designer', decidedAt: '2026-11-02' }] } };
    const pictureOf = drawing({ a: { default: 1 }, b: { default: 1 } });

    expect(await identicalRenderLinesOf({ product, sketch: rejected, load, pictureOf, boxOf })).toEqual([]);
  });

  it('takes the first changed state from the pixel diff of design shot, not from the PNG bytes', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf: PictureOf = async ({ sketch: drawn, state }) => {
      const pixels: Record<string, Record<string, number[]>> = {
        a: { default: [0, 1], hover: [2] },
        b: { default: [0, 1], hover: [3] },
      };

      return { png: Buffer.from(pixels[drawn?.variant ?? 'now']?.[state] ?? [0]), marks: [] };
    };

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([]);
  });

  it('takes the first changed state at the frame design shot draws, the first width', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const wide: SketchPartLoader = async () => ({
      default: {
        note: 'n',
        widths: [320, 1440],
        states: { default: {}, hover: {} },
        render: () => ({ body: '', styles: '' }),
      },
    });
    const pictureOf: PictureOf = async ({ sketch: drawn, state, width }) => {
      const pixels: Record<string, number> = {
        'a default 1440': 5,
        'a hover 320': 2,
        'b default 1440': 5,
        'b hover 320': 3,
      };

      return { png: Buffer.from([pixels[`${drawn?.variant ?? 'now'} ${state} ${width}`] ?? 0]), marks: [] };
    };

    expect(await identicalRenderLinesOf({ product, sketch, load: wide, pictureOf, boxOf })).toEqual([]);
  });

  it('shoots up to DRAWS_AT_ONCE states at once and keeps their order', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const names = Array.from({ length: DRAWS_AT_ONCE * 2 }, (_, at) => `s${at}`);
    const many: SketchPartLoader = async () => ({
      default: {
        note: 'n',
        states: Object.fromEntries(names.map((name) => [name, {}])),
        render: () => ({ body: '', styles: '' }),
      },
    });
    let running = 0;
    let most = 0;
    const pictureOf: PictureOf = async ({ sketch: drawn, state }) => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;

      if (state === 's1') throw new Error('broken');

      return { png: Buffer.from([drawn?.variant === 'now' || !drawn ? 0 : 1]), marks: [] };
    };

    const lines = await identicalRenderLinesOf({ product, sketch, load: many, pictureOf, boxOf });

    expect(most).toBe(DRAWS_AT_ONCE);
    expect(lines).toEqual([
      `elements/hero variant b draws the same pixels as variant a in every state (${names.filter((name) => name !== 's1').join(', ')}) - it adds nothing visible: redraw it`,
    ]);
  });

  it('names a variant that fails to load as not compared and still compares the others', async () => {
    const { product, sketch } = acme(['a', 'b', 'c']);
    const loadWithBroken: SketchPartLoader = async ({ sketch: drawn }) => {
      if (drawn?.variant === 'a') throw new Error('boom');

      return load({ file: '', product: '', sketch: drawn });
    };
    const pictureOf = drawing({
      now: { default: 0, hover: 0 },
      b: { default: 1, hover: 2 },
      c: { default: 1, hover: 2 },
    });
    const lines = await identicalRenderLinesOf({ product, sketch, load: loadWithBroken, pictureOf, boxOf });

    expect(lines).toEqual([
      expect.stringContaining('elements/hero variant c draws the same pixels as variant b in every state'),
      'elements/hero variant a was not compared: it failed to load (boom)',
    ]);
  });

  const badgeLoadOf =
    (fileOf: (variant: string | undefined) => string): SketchPartLoader =>
    async ({ sketch: drawn }) => {
      const source = readFileSync(
        join(__dirname, '__fixtures__', 'sketch-status-badge-edit', `${fileOf(drawn?.variant)}.ts.txt`),
        'utf8',
      );
      const block = /states: \{([^}]*\}[^}]*)*?\n {2}\}/.exec(source)?.[0] ?? '';
      const states = Object.fromEntries([...block.matchAll(/^ {4}(\w+):/gm)].map(([, state]) => [state, {}]));

      return { default: { note: 'n', states, render: () => ({ body: '', styles: '' }) } };
    };
  const badgeLoad = badgeLoadOf((variant) => variant ?? 'product');
  const pictureOf: PictureOf = async ({ state }) => ({ png: Buffer.from(state), marks: [] });

  it('counts a state that only one variant draws as a visible difference, as in the sketch-status-badge edit', async () => {
    const { product, sketch } = acme(['old', 'new']);

    expect(await identicalRenderLinesOf({ product, sketch, load: badgeLoad, pictureOf, boxOf })).not.toContainEqual(
      expect.stringContaining('as variant old'),
    );
  });

  it('accepts the new variant of an edit sketch drawing like the product, as in the sketch-status-badge edit', async () => {
    const { product, sketch } = acme(['new', 'old'], 'edit');

    expect(await identicalRenderLinesOf({ product, sketch, load: badgeLoad, pictureOf, boxOf })).toEqual([]);
  });

  it('still names the old variant of an edit sketch that draws like the new one', async () => {
    const { product, sketch } = acme(['new', 'old'], 'edit');
    const load = badgeLoadOf((variant) => (variant === 'old' ? 'new' : (variant ?? 'product')));

    expect(await identicalRenderLinesOf({ product, sketch, load, pictureOf, boxOf })).toEqual([
      'elements/hero@edit variant old draws the same pixels as variant new in every state (drawing, waiting, paused, failed) - it adds nothing visible: redraw it',
    ]);
  });

  it('never holds an edit sketch whose new variant adds a state that fails to draw, as in the studio-menu winter edit', async () => {
    const { product, sketch } = acme(['new', 'old'], 'edit');
    const withWinter: SketchPartLoader = async ({ sketch: drawn }) => ({
      default: {
        note: 'n',
        states: drawn?.variant === 'new' ? { default: {}, hover: {}, winter: {} } : { default: {}, hover: {} },
        render: () => ({ body: '', styles: '' }),
      },
    });
    const failingWinter: PictureOf = async ({ state }) => {
      if (state === 'winter') throw new Error('snow tracks not exported yet');

      return { png: Buffer.from(state), marks: [] };
    };
    const renders = await identicalRendersOf({ product, sketch, load: withWinter, pictureOf: failingWinter, boxOf });

    expect(editHoldsOf(sketch, renders)).toBe(false);
  });
});

describe('sketchRendersOf on the product surface', () => {
  const WHITE = [255, 255, 255, 255];
  const CLEAR = [0, 0, 0, 0];
  const pngOf = (pixel: (x: number, y: number) => number[]) =>
    encodePng({
      width: 4,
      height: 4,
      data: Buffer.from(Array.from({ length: 16 }, (_, at) => pixel(at % 4, Math.floor(at / 4))).flat()),
    });
  const corner = (x: number, y: number) => (x === 0 || x === 3) && (y === 0 || y === 3);
  const shots: Record<string, Buffer> = {
    now: pngOf(() => [128, 128, 128, 255]),
    a: pngOf((x, y) => (corner(x, y) ? CLEAR : WHITE)),
    b: pngOf(() => WHITE),
  };
  const onWhiteBoxOf: BoxOf = async (before, after) => {
    const [one, other] = [before, after].map((png) => decodePng(onGroundOf(png)).data);

    return one?.equals(other ?? Buffer.alloc(0)) ? [] : [{ x: 0, y: 0, width: 4, height: 4 }];
  };

  it('tells a light pill from a light rectangle on a dark product surface, as the tomflix hero button', async () => {
    const { product, sketch } = acme(['a', 'b']);
    const pictureOf: PictureOf = async ({ sketch: drawn }) => ({
      png: shots[drawn?.variant ?? 'now'] as Buffer,
      marks: [],
      ground: [0, 0, 0],
    });

    const renders = await sketchRendersOf({ product, sketch, load, pictureOf, boxOf: onWhiteBoxOf });

    expect(renders.identical).toEqual([]);
    expect(renders.alike).toEqual([]);
  });
});
