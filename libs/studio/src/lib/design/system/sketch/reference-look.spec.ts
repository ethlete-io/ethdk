import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decodePng, encodePng } from '../part-compare';
import {
  elementSpansOf,
  firstObjectShapeOf,
  referenceElementFindingsOf,
  referenceLinesOf,
  referencePairOf,
  referenceShapeWarningsOf,
  withReference,
} from './reference-look';
import { Sketch, SketchReference } from './sketch';

const GROUND = [13, 17, 23];
const POSTER = [200, 120, 60];

const picture = (width: number, height: number, boxes: { x: number; y: number; w: number; h: number }[]) => {
  const data = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const inside = boxes.some((box) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h);
      const [r, g, b] = inside ? POSTER : GROUND;

      data.set([r ?? 0, g ?? 0, b ?? 0, 255], (y * width + x) * 4);
    }

  return encodePng({ width, height, data });
};

const twoPortraitCards = () =>
  picture(300, 200, [
    { x: 20, y: 20, w: 100, h: 150 },
    { x: 150, y: 20, w: 100, h: 150 },
  ]);

let productDir = '';

beforeEach(() => {
  productDir = mkdtempSync(join(tmpdir(), 'reference-look-'));
  mkdirSync(join(productDir, 'assets', 'reference'), { recursive: true });
  writeFileSync(join(productDir, 'assets', 'reference', 'title-card.png'), twoPortraitCards());
});

afterEach(() => rmSync(productDir, { recursive: true, force: true }));

const IMAGE = 'assets/reference/title-card.png';

const sketchOf = (options: {
  reference?: SketchReference;
  rounds?: string[];
  rejected?: string[];
  variants?: string[];
}) =>
  ({
    target: 'components/title-card',
    targets: ['components/title-card'],
    variants: options.variants ?? ['a', 'b', 'c'],
    rounds: (options.rounds ?? ['r1']).map((key) => ({ key, title: key, note: 'n' })),
    variantInfo: {},
    rejections: Object.fromEntries(
      (options.rejected ?? []).map((variant) => [variant, [{ by: 'designer', decidedAt: '2026-12-06' }]]),
    ),
    reference: options.reference,
  }) as unknown as Sketch;

const referenceOf = (change: Parameters<typeof withReference>[0]['change'] = {}) =>
  withReference({ reference: { images: { film: IMAGE }, by: 'm' }, change, by: 'm' });

describe('referenceLinesOf', () => {
  it('refuses a sketch whose variants all leave the reference look, as the tomflix title-card did', () => {
    const lines = referenceLinesOf({ sketch: sketchOf({ reference: referenceOf() }), productDir });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('REFERENCE-UNKEPT components/title-card has the reference look film: ' + IMAGE);
    expect(lines[0]).toContain('--keeps <variant>');
  });

  it('passes once a live variant keeps the look', () => {
    expect(referenceLinesOf({ sketch: sketchOf({ reference: referenceOf({ keeps: 'c' }) }), productDir })).toEqual([]);
  });

  it('refuses when the only keeping variant is rejected or gone', () => {
    const reference = referenceOf({ keeps: 'c' });

    expect(referenceLinesOf({ sketch: sketchOf({ reference, rejected: ['c'] }), productDir })[0]).toContain(
      'REFERENCE-UNKEPT',
    );
    expect(referenceLinesOf({ sketch: sketchOf({ reference, variants: ['a', 'b'] }), productDir })[0]).toContain(
      'REFERENCE-UNKEPT',
    );
  });

  it('refuses a running round whose only keeping variant sits in a lost round', () => {
    const sketch = {
      ...sketchOf({ reference: referenceOf({ keeps: 'b' }), variants: ['b', 'c'], rounds: ['r2', 'r3'] }),
      variantInfo: { b: { round: 'r2' }, c: { round: 'r3' } },
    } as Sketch;

    expect(referenceLinesOf({ sketch, productDir })[0]).toContain('REFERENCE-UNKEPT');
  });

  it('lets the running round leave the look only when it says why', () => {
    const departs = referenceOf({ departs: { round: 'r2', why: 'Tom: zeig mir Querformat' } });

    expect(referenceLinesOf({ sketch: sketchOf({ reference: departs, rounds: ['r1', 'r2'] }), productDir })).toEqual(
      [],
    );
    expect(
      referenceLinesOf({ sketch: sketchOf({ reference: departs, rounds: ['r1', 'r2', 'r3'] }), productDir })[0],
    ).toContain('REFERENCE-UNKEPT');
  });

  it('names a reference picture the product lacks, and asks nothing of a sketch without a reference', () => {
    const lost = withReference({
      reference: undefined,
      change: { image: { state: 'film', image: 'assets/x.png' }, keeps: 'a' },
      by: 'm',
    });

    expect(referenceLinesOf({ sketch: sketchOf({ reference: lost }), productDir })).toEqual([
      'REFERENCE-MISSING components/title-card: the reference picture assets/x.png is not in the product',
    ]);
    expect(referenceLinesOf({ sketch: sketchOf({}), productDir })).toEqual([]);
  });
});

describe('referencePairOf', () => {
  it('takes a PNG under the product assets', () => {
    expect(referencePairOf({ pair: `film=${IMAGE}`, productDir })).toEqual({ state: 'film', image: IMAGE });
  });

  it('refuses a picture outside assets, no PNG, a missing one, and no pair', () => {
    expect(referencePairOf({ pair: 'film=../shot.png', productDir })).toContain("not under the product's assets/");
    expect(referencePairOf({ pair: 'film=assets/reference/title-card.webp', productDir })).toContain('is no .png');
    expect(referencePairOf({ pair: 'film=assets/none.png', productDir })).toContain('does not exist');
    expect(referencePairOf({ pair: IMAGE, productDir })).toContain('needs <state>=<image>');
  });
});

describe('firstObjectShapeOf', () => {
  it('reads the first card from the left, not the row of cards', () => {
    expect(firstObjectShapeOf(decodePng(twoPortraitCards()))).toBeCloseTo(100 / 150);
    expect(firstObjectShapeOf(decodePng(picture(50, 50, [])))).toBeNull();
  });
});

describe('referenceShapeWarningsOf', () => {
  const warningsFor = (shot: Buffer | null) =>
    referenceShapeWarningsOf({
      sketch: sketchOf({ reference: referenceOf({ keeps: 'b' }) }),
      productDir,
      part: 'components/title-card',
      variants: [
        { name: 'a', states: new Map([['film', { shot: picture(400, 200, [{ x: 10, y: 10, w: 380, h: 180 }]) }]]) },
        { name: 'b', states: new Map(shot ? [['film', { shot }]] : []) },
      ],
    });

  it('warns when the keeping variant draws a wide tile where the reference shows a portrait card', () => {
    const lines = warningsFor(picture(400, 200, [{ x: 10, y: 10, w: 320, h: 180 }]));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('REFERENCE-SHAPE components/title-card variant b keeps the reference look');
    expect(lines[0]).toContain('1.78:1');
  });

  it('passes a keeping variant drawn in the reference shape, and asks only the keeping variant', () => {
    expect(warningsFor(picture(200, 260, [{ x: 30, y: 30, w: 120, h: 180 }]))).toEqual([]);
  });

  it('warns when the keeping variant draws no state of the referenced case', () => {
    expect(warningsFor(null)[0]).toContain('draws no state film');
  });
});

const referenceElementLinesOf = (options: Parameters<typeof referenceElementFindingsOf>[0]) =>
  referenceElementFindingsOf(options).map(({ line }) => line);

describe('referenceElementLinesOf', () => {
  const fixture = (name: string) => join(__dirname, '__fixtures__', 'reference-elements', name);
  const CAPSULE = 'assets/reference/search-capsule.png';
  const linesFor = (shot: string) => {
    copyFileSync(fixture('reference.png'), join(productDir, CAPSULE));

    return referenceElementLinesOf({
      sketch: {
        ...sketchOf({ variants: ['a', 'b'] }),
        target: 'components/search-capsule',
        reference: { images: { desktop: CAPSULE }, keeps: ['b'], by: 'm' },
      } as Sketch,
      productDir,
      part: 'components/search-capsule',
      variants: [
        { name: 'a', states: new Map([['desktop', { shot: readFileSync(fixture('b-desktop.png')) }]]) },
        { name: 'b', states: new Map([['desktop', { shot: readFileSync(fixture(shot)) }]]) },
      ],
    });
  };

  it('refuses the kept capsule that drops the menu icon of the reference, as tomflix search-capsule b did', () => {
    const lines = linesFor('b-desktop.png');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('REFERENCE-DROPPED components/search-capsule variant b keeps the reference look');
    expect(lines[0]).toContain('draws 2 separate elements across its first object where ' + CAPSULE + ' shows 3');
    expect(lines[0]).toContain('reference starts at 3%, 9%, 82% of its width, drawn at 3%, 81%');
    expect(lines[0]).toContain('sketch reference components/search-capsule --departs "<what the user asked>"');
  });

  it('asks nothing of a variant that does not keep the reference, as a round that leaves the look draws it', () => {
    expect(linesFor('b-scrolled.png').concat(linesFor('b-desktop.png'))).not.toContainEqual(
      expect.stringContaining('variant a '),
    );
  });

  it('asks nothing of a keeping variant of a lost round once the running round redraws it, as tomflix c did', () => {
    copyFileSync(fixture('reference.png'), join(productDir, CAPSULE));

    const lines = referenceElementLinesOf({
      sketch: {
        ...sketchOf({ variants: ['b', 'c'], rounds: ['r2', 'r3'] }),
        variantInfo: { b: { round: 'r2' }, c: { round: 'r3' } },
        target: 'components/search-capsule',
        reference: { images: { desktop: CAPSULE }, keeps: ['b', 'c'], by: 'm' },
      } as Sketch,
      productDir,
      part: 'components/search-capsule',
      variants: [
        { name: 'b', states: new Map([['desktop', { shot: readFileSync(fixture('b-desktop.png')) }]]) },
        { name: 'c', states: new Map([['desktop', { shot: readFileSync(fixture('b-scrolled.png')) }]]) },
      ],
    });

    expect(lines).toEqual([]);
  });

  it('passes the same capsule drawn with its menu icon', () => {
    expect(linesFor('b-scrolled.png')).toEqual([]);
  });

  it('reads the menu icon, the search field and the A-Z with filter as the elements of the reference', () => {
    const spans = elementSpansOf(decodePng(readFileSync(fixture('reference.png'))));

    expect(spans.map((span) => Math.round(span.from * 100))).toEqual([3, 9, 82]);
  });

  it('reads no element in a plain card or an empty picture', () => {
    expect(elementSpansOf(decodePng(picture(200, 200, [{ x: 20, y: 20, w: 40, h: 40 }])))).toEqual([]);
    expect(elementSpansOf(decodePng(picture(50, 50, [])))).toEqual([]);
  });
});
