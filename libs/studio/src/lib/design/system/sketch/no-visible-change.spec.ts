import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, dirname, join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { PictureOf } from '../../merge-compare';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import {
  autoMergeForecastLineOf,
  autoMergeForecastOf,
  changedStateCountLinesOf,
  noChangedStateLinesOf,
  sketchShowsNoChange,
  variantChangesOf,
  variantLoadProblemsOf,
} from './no-visible-change';
import { createSketch, Sketch, variantDirOf } from './sketch';
import { SketchPartLoader } from './unchanged-states';
import { VariantChange } from './viewed-shots';

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-no-change-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['a'] }) as Sketch;

  return { product, sketch, css: resolve(variantDirOf(sketch, 'a'), 'elements', 'hero', 'hero.css') };
};

const load: SketchPartLoader = async ({ file }) => ({
  default: {
    states: { default: { title: 'Dune' } },
    render: ({ title }: { title: string }) => ({
      body: `<h1>${title}</h1>`,
      styles: readFileSync(resolve(dirname(file), 'hero.css'), 'utf8'),
    }),
  },
});

const pictureWith =
  (pixel: (sketched: boolean) => number): PictureOf =>
  async ({ sketch }) => ({ png: Buffer.from([1, 2, pixel(sketch !== null)]), marks: [] });

describe('sketchShowsNoChange', () => {
  it('is true when every state draws the same pixels', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* same look */\n`);

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf: pictureWith(() => 0) })).toBe(true);
  });

  it('names the changed states when one pixel differs', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* one pixel */\n`);

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf: pictureWith((sketched) => +sketched) })).toBe(
      'variant a changes default',
    );
  });

  it('accepts a difference that one more drawing of both sides does not repeat', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* odd picture */\n`);

    let drawn = 0;
    const pictureOf: PictureOf = async ({ sketch: drawing, fresh }) => ({
      png: Buffer.from([1, 2, drawn++ === 1 && !fresh && drawing !== null ? 1 : 0]),
      marks: [],
    });

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf })).toBe(true);
  });

  it('still names a difference that one more drawing of both sides repeats', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* real change */\n`);

    const fresh: boolean[] = [];
    const pictureOf: PictureOf = async ({ sketch: drawing, fresh: again }) => {
      fresh.push(!!again);

      return { png: Buffer.from([1, 2, +(drawing !== null)]), marks: [] };
    };

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf })).toBe('variant a changes default');
    expect(fresh).toContain(true);
  });

  it('names the state of a part that shows the target when only that part changes', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* the page breaks */\n`);

    const pictureOf: PictureOf = async ({ part, sketch: drawn }) => ({
      png: Buffer.from([1, 2, part === 'pages/home' && drawn !== null ? 1 : 0]),
      marks: [],
    });

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf })).toBe(
      'variant a changes pages/home default',
    );
  });

  it('stops when one of two variants changes a token the product stylesheet imports, though the markup is the same', async () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-design-no-change-'));

    cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
    writeFileSync(join(target, '.ethlete/design/acme/styles.css'), "@import './foundations/palette/palette.css';\n");

    const config = { ...readConfig(target)?.products?.['acme'], styles: ['.ethlete/design/acme/styles.css'] };
    const product = resolveProduct({ target, name: 'acme', config });
    const sketch = createSketch({
      product,
      sketch: { layer: 'foundations', name: 'palette' },
      variants: ['a', 'b'],
    }) as Sketch;
    const css = resolve(variantDirOf(sketch, 'a'), 'foundations', 'palette', 'palette.css');

    writeFileSync(css, readFileSync(css, 'utf8').replace('#e4572e', '#13579b'));

    const tokens: SketchPartLoader = async () => ({
      default: { states: { default: {} }, render: () => ({ body: '<p class="acme-swatch"></p>', styles: '' }) },
    });
    const pictureOf: PictureOf = async ({ part, sketch: drawn }) => ({
      png: Buffer.from([1, 2, part === 'foundations/palette' && drawn?.variant === 'a' ? 1 : 0]),
      marks: [],
    });

    expect(await sketchShowsNoChange({ product, sketch, load: tokens, pictureOf })).toBe('variant a changes default');
  });

  it('names the failed shot', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* broken */\n`);

    const pictureOf: PictureOf = async () => {
      throw new Error('no browser');
    };

    expect(await sketchShowsNoChange({ product, sketch, load, pictureOf })).toBe(
      'variant a changes default - a shot failed: no browser',
    );
  });

  it('ignores a rejected variant that changes the look', async () => {
    const { product, sketch, css } = acme();

    writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* one pixel */\n`);

    const rejected = {
      ...sketch,
      rejections: { a: [{ by: 'designer', decidedAt: '2026-10-30T00:00:00.000Z' }] },
    } as Sketch;
    const pictureOf = pictureWith((sketched) => +sketched);

    expect(await sketchShowsNoChange({ product, sketch: rejected, load, pictureOf })).toBe(
      'the sketch has no live variant',
    );
  });

  it('compares every target of a sketch with several targets and names the part that changes', async () => {
    const { product } = acme();
    const sketch = createSketch({
      merge: 'override',
      product,
      sketch: { layer: 'components', name: 'button' },
      others: [{ layer: 'components', name: 'card' }],
      variants: ['a'],
    }) as Sketch;
    const card = resolve(variantDirOf(sketch, 'a'), 'components/card/card.css');
    const byFolder: SketchPartLoader = async ({ file }) => ({
      default: {
        states: { default: {} },
        render: () => ({
          body: '<p></p>',
          styles: readFileSync(resolve(dirname(file), `${basename(dirname(file))}.css`), 'utf8'),
        }),
      },
    });

    expect(await sketchShowsNoChange({ product, sketch, load: byFolder, pictureOf: pictureWith(() => 0) })).toBe(true);

    writeFileSync(card, `${readFileSync(card, 'utf8')}\n/* one pixel */\n`);

    expect(
      await sketchShowsNoChange({ product, sketch, load: byFolder, pictureOf: pictureWith((sketched) => +sketched) }),
    ).toBe('variant a changes components/card default');
  });
});

describe('variantChangesOf', () => {
  const buttonAndCard = () => {
    const { product } = acme();
    const sketch = createSketch({
      merge: 'override',
      product,
      sketch: { layer: 'components', name: 'button' },
      others: [{ layer: 'components', name: 'card' }],
      variants: ['a'],
    }) as Sketch;
    const byFolder: SketchPartLoader = async ({ file }) => ({
      default: {
        states: { default: {}, hover: {} },
        render: () => ({
          body: '<p></p>',
          styles: readFileSync(resolve(dirname(file), `${basename(dirname(file))}.css`), 'utf8'),
        }),
      },
    });
    const edit = (part: string) => {
      const css = resolve(variantDirOf(sketch, 'a'), `components/${part}/${part}.css`);

      writeFileSync(css, `${readFileSync(css, 'utf8')}\n/* one pixel */\n`);
    };

    return { product, sketch, load: byFolder, edit };
  };

  it('counts no changed state of a variant that draws the same pixels', async () => {
    const { product, sketch, load: byFolder } = buttonAndCard();

    expect(await variantChangesOf({ product, sketch, load: byFolder, pictureOf: pictureWith(() => 0) })).toEqual([
      { variant: 'a', changed: 0, change: null },
    ]);
  });

  it('counts the changed states of every target, not only of the first one that changes', async () => {
    const { product, sketch, load: byFolder, edit } = buttonAndCard();

    edit('button');
    edit('card');

    expect(
      await variantChangesOf({ product, sketch, load: byFolder, pictureOf: pictureWith((sketched) => +sketched) }),
    ).toEqual([
      {
        variant: 'a',
        changed: 4,
        change: 'variant a changes components/button default, hover; variant a changes components/card default, hover',
      },
    ]);
  });

  it.each([
    { restChanged: true, drawsHover: false, fallback: true },
    { restChanged: true, drawsHover: true, fallback: false },
    { restChanged: false, drawsHover: false, fallback: false },
  ])(
    'finds SDK fallbacks only for a changed rest with missing interactions ($restChanged, $drawsHover)',
    async ({ restChanged, drawsHover, fallback }) => {
      const { product } = acme();
      const sketch = createSketch({
        merge: 'override',
        product,
        sketch: { layer: 'components', name: 'card' },
        variants: ['a'],
      }) as Sketch;
      const grid = {
        columns: ['rest', 'hover', 'active', 'focus-visible'],
        rows: { preview: { rest: 'neutral', hover: 'pointed', active: 'pressed', 'focus-visible': 'focused' } },
      };
      const load: SketchPartLoader = async ({ sketch: drawn }) => ({
        default: {
          states: drawn
            ? { neutral: {}, ...(drawsHover ? { pointed: {}, pressed: {}, focused: {} } : {}) }
            : {
                neutral: {},
                pointed: {},
                pressed: {},
                focused: {},
              },
          grid,
          render: () => ({ body: '<div></div>', styles: drawn ? 'div { border-radius: 12px }' : '' }),
        },
      });

      const [change] = (await variantChangesOf({
        product,
        sketch,
        load,
        pictureOf: pictureWith((sketched) => +(sketched && restChanged)),
      })) as VariantChange[];

      expect(change?.interactionFallbacks).toEqual(
        fallback
          ? ['pointed', 'pressed', 'focused'].map((state) => ({ part: 'components/card', state, rest: 'neutral' }))
          : undefined,
      );
    },
  );
});

describe('variantChangesOf of an edit sketch', () => {
  it('names for new only the states whose pixels differ from old, the last merged look', async () => {
    const { product } = acme();
    const sketch = createSketch({
      product,
      sketch: { layer: 'elements', name: 'hero', sketch: 'edit' },
      variants: ['old', 'new'],
    }) as Sketch;
    const oldCss = resolve(variantDirOf(sketch, 'old'), 'elements', 'hero', 'hero.css');

    writeFileSync(oldCss, `${readFileSync(oldCss, 'utf8')}\n/* last merged look */\n`);

    const twoStates: SketchPartLoader = async ({ file }) => ({
      default: {
        states: { closed: {}, busy: {} },
        render: () => ({ body: '<p></p>', styles: readFileSync(resolve(dirname(file), 'hero.css'), 'utf8') }),
      },
    });
    const pictureOf: PictureOf = async ({ sketch: drawn, state }) => ({
      png: Buffer.from([1, 2, drawn?.variant === 'old' && state === 'busy' ? 1 : 0]),
      marks: [],
    });

    expect(await variantChangesOf({ product, sketch, load: twoStates, pictureOf })).toEqual([
      { variant: 'new', changed: 1, change: 'variant new changes busy' },
      { variant: 'old', changed: 1, change: 'variant old changes busy' },
    ]);
  });
});

describe('changedStateCountLinesOf', () => {
  it('prints the count of changed states per variant, and why a variant has none to count', () => {
    const { sketch } = acme();

    expect(
      changedStateCountLinesOf({
        sketch,
        changes: [
          { variant: 'a', changed: 3, change: 'variant a changes default, hover, active' },
          { variant: 'b', changed: 0, change: null },
          { variant: 'c', changed: null, change: 'variant c also holds components/card' },
        ],
      }),
    ).toEqual([
      'CHANGED STATES variant a of elements/hero: 3',
      'CHANGED STATES variant b of elements/hero: 0',
      'CHANGED STATES variant c of elements/hero: not counted - variant c also holds components/card',
    ]);
  });

  it('feeds the NO-CHANGED-STATE guard: exactly the variants it counts 0 for', () => {
    const { sketch } = acme();
    const changes = [
      { variant: 'a', changed: 0, change: null },
      { variant: 'b', changed: null, change: 'variant b also holds components/card' },
      { variant: 'c', changed: 1, change: 'variant c changes default' },
    ];

    expect(noChangedStateLinesOf({ sketch, changes, noVisibleChange: false })).toEqual([
      expect.stringMatching(/^NO-CHANGED-STATE variant a of elements\/hero /u),
    ]);
  });
});

describe('variantLoadProblemsOf', () => {
  it('names each live variant whose target throws on load, and nothing when all load', async () => {
    const { product, sketch } = acme();
    const throwing: SketchPartLoader = async () => {
      throw new ReferenceError('exports is not defined');
    };

    expect(await variantLoadProblemsOf({ product, sketch, load })).toEqual([]);
    expect(await variantLoadProblemsOf({ product, sketch, load: throwing })).toEqual([
      'variant a elements/hero does not load: exports is not defined',
    ]);
  });
});

describe('autoMergeForecastOf', () => {
  it('forecasts a merge only when no variant changes a state, and words the line for the report', () => {
    expect(autoMergeForecastOf([{ variant: 'a', changed: 0, change: null }])).toBe(true);
    expect(autoMergeForecastOf([{ variant: 'a', changed: 2, change: 'variant a changes default' }])).toBe(
      'variant a changes default',
    );
    expect(autoMergeForecastOf(null)).toBe('new part, the user merges');
    expect(autoMergeForecastOf('the sketch has no live variant')).toBe('the sketch has no live variant');
    expect(autoMergeForecastLineOf(true)).toBe('auto-merge forecast: merges by itself');
    expect(autoMergeForecastLineOf('new part, the user merges')).toBe(
      'auto-merge forecast: the user merges - new part, the user merges',
    );
  });
});
