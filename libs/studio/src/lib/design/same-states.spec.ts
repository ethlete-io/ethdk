import { cpSync, mkdtempSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from './design-config';
import { PictureOf } from './merge-compare';
import { sameStateLinesOf } from './same-states';
import { resolveProduct } from './system/resolve-product';
import { createSketch, Sketch } from './system/sketch/sketch';
import { SketchPartLoader } from './system/sketch/unchanged-states';

const SHOTS = resolve(__dirname, '__fixtures__', 'same-states');

const buttonSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-same-states-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['b'] }) as Sketch;

  return { product, sketch };
};

const loadOf =
  (...names: string[]): SketchPartLoader =>
  async () => ({ default: { states: Object.fromEntries(names.map((name) => [name, {}])) } });

// The shots of client run 2026-11-29-0107: variant b's danger-active differs from danger by at most 9 of 255.
const pictureOf: PictureOf = async ({ state }) => ({ png: readFileSync(join(SHOTS, `${state}.png`)), marks: [] });

describe('sameStateLinesOf', () => {
  it('names the danger and danger-active states of the client run that draw no visible difference', async () => {
    const { product, sketch } = buttonSketch();

    const lines = await sameStateLinesOf({
      product,
      sketch,
      load: loadOf('danger', 'danger-hover', 'danger-active'),
      pictureOf,
    });

    expect(lines).toEqual([
      'elements/hero b: elements/hero danger draws the same as danger-active in every frame - give one a change the user sees, or drop it',
    ]);
  });

  it('stays silent when every state draws its own picture', async () => {
    const { product, sketch } = buttonSketch();

    expect(await sameStateLinesOf({ product, sketch, load: loadOf('danger', 'danger-hover'), pictureOf })).toEqual([]);
  });
});
