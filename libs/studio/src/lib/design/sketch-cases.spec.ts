import { cpSync, existsSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from './design-config';
import { addCases, casesOf, missingCaseLinesOf, readCases } from './sketch-cases';
import { resolveProduct } from './system/resolve-product';
import { createSketch, readSketch, Sketch } from './system/sketch/sketch';
import { SketchPartLoader } from './system/sketch/unchanged-states';

const cardSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-cases-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['a', 'b'] }) as Sketch;

  return { product, sketch };
};

const loadOf =
  (parts: Record<string, Record<string, unknown>>): SketchPartLoader =>
  async ({ sketch }) => ({ default: parts[sketch?.variant ?? ''] ?? {} });

const states = (...names: string[]) => Object.fromEntries(names.map((name) => [name, {}]));

// The card of client run 2026-11-29-0107: seven content states at two widths, no hover, focus, long title or badge.
const runCard = {
  widths: [175, 320],
  states: states('logo', 'wide-logo', 'tall-logo', 'no-logo', 'no-poster', 'series', 'new'),
};

describe('missingCaseLinesOf', () => {
  it('refuses the card of the client run that drew none of hover, focus, long title and the new-episode badge', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = addCases(card.sketch, ['hover', 'focus', 'long-title', 'new-episode']);

    const lines = await missingCaseLinesOf({ product, sketch, load: loadOf({ a: runCard, b: runCard }) });

    expect(lines).toEqual([
      'elements/hero a: no state draws hover, focus, long-title, new-episode, which the source design shows - draw a state named after each case; a case never waits for a later round',
      'elements/hero b: no state draws hover, focus, long-title, new-episode, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('refuses the title card of client run 2026-11-29-1248 whose own cases left out hover and focus of its link', async () => {
    const card = cardSketch();
    const { product } = card;
    const runCases = ['movie', 'series', 'new', 'no-logo', 'no-poster', 'long-title', 'phone'];
    const sketch = addCases(card.sketch, runCases);
    const titleCard = {
      states: states(...runCases),
      controls: { card: { kind: 'button', input: ['pointer', 'keyboard'] } },
    };

    const lines = await missingCaseLinesOf({ product, sketch, load: loadOf({ a: titleCard, b: titleCard }) });

    expect(lines).toEqual([
      'elements/hero a: no state draws hover, focus, which the source design shows - draw a state named after each case; a case never waits for a later round',
      'elements/hero b: no state draws hover, focus, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('names only the cases a variant lacks, and counts a state word, an interaction and a width', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = addCases(card.sketch, ['hover', 'focus', 'long-title', '390']);

    const lines = await missingCaseLinesOf({
      product,
      sketch,
      load: loadOf({
        a: {
          ...runCard,
          states: { ...runCard.states, ...states('logo-hover', 'long-title') },
          interactions: ['focus'],
        },
        b: { widths: [1440, 390], states: states('logo', 'long-title', 'logo-hover', 'focus') },
      }),
    });

    expect(lines).toEqual([
      'elements/hero a: no state draws 390, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('keeps every recorded case in sketch.json when more are added', () => {
    const { sketch } = cardSketch();

    addCases(addCases(sketch, ['mobile', 'hover']), ['focus']);

    expect(readCases(readSketch({ product: 'acme', dir: sketch.dir }) as Sketch)).toEqual(['mobile', 'hover', 'focus']);
  });

  it('reads the cases.json of an older sketch and moves it into sketch.json on the next record', () => {
    const { sketch } = cardSketch();

    writeFileSync(join(sketch.dir, 'cases.json'), JSON.stringify({ cases: ['mobile'] }));

    expect(readCases(sketch)).toEqual(['mobile']);

    addCases(sketch, ['hover']);

    expect(existsSync(join(sketch.dir, 'cases.json'))).toBe(false);
    expect(readCases(readSketch({ product: 'acme', dir: sketch.dir }) as Sketch)).toEqual(['mobile', 'hover']);
  });

  it('takes only state names', () => {
    expect(casesOf('mobile, Hover,')).toBe(
      '--cases takes state names in kebab case (or a width in px): Hover is none - name the state after the case, e.g. long-title',
    );
    expect(casesOf('mobile,long-title,mobile')).toEqual(['mobile', 'long-title']);
  });

  it('asks nothing of a sketch without recorded cases', async () => {
    const { product, sketch } = cardSketch();

    expect(await missingCaseLinesOf({ product, sketch, load: loadOf({ a: runCard, b: runCard }) })).toEqual([]);
  });
});
