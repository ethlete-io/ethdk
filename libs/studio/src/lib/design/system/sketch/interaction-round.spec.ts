import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { interactionRoundFindingsOf } from './interaction-round';
import { readyFindingLinesOf } from './ready-findings';
import { addVariant, createSketch, Sketch, SketchTarget } from './sketch';
import { forgetUnchangedStates, SketchPartLoader } from './unchanged-states';

const productOf = (options: { mergedTitleCard?: boolean } = {}) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-interaction-round-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });

  if (options.mergedTitleCard) {
    const dir = join(target, '.ethlete', 'design', 'acme', 'components', 'title-card');

    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'title-card.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'title-card.css'), '');
  }

  return resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
};

const restOnly = { states: { logo: {}, fallback: {} }, grid: { rows: { logo: { rest: 'logo' } } } };

const interactive = (interactions: string[]) => ({
  controls: { play: { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: Object.fromEntries(['logo', ...interactions.map((each) => `logo-${each}`)].map((state) => [state, {}])),
  grid: {
    columns: ['rest', ...interactions],
    rows: { logo: { rest: 'logo', ...Object.fromEntries(interactions.map((each) => [each, `logo-${each}`])) } },
  },
});

const handWrittenTitleCard = (hover: Record<string, unknown> = { interaction: 'hover' }) => ({
  controls: { card: { kind: 'button', input: ['pointer', 'keyboard'] } },
  states: { film: {}, '4k': {}, hover, 'focus-visible': {}, active: {} },
  render: (props: Record<string, unknown>) => ({
    body: `<button data-et-control="card">${JSON.stringify(props)}</button>`,
    styles: '',
  }),
});

const loading =
  (byVariant: Record<string, unknown>): SketchPartLoader =>
  async ({ sketch }) => ({ default: byVariant[sketch?.variant ?? ''] });

const titleCard = (
  product: ReturnType<typeof productOf>,
  target: SketchTarget = { layer: 'components', name: 'title-card' },
) => createSketch({ product, sketch: target, variants: ['a', 'b'] }) as Sketch;

const classify = async (options: Parameters<typeof interactionRoundFindingsOf>[0]) =>
  readyFindingLinesOf({ ...options, findings: await interactionRoundFindingsOf(options) });

const interactionRoundLinesOf = async (options: Parameters<typeof interactionRoundFindingsOf>[0]) =>
  (await classify(options)).refusals;

// Decision 25.11. (B752): the first sketch of a new part draws every variant only at rest per content, and only the round after the pick of a base variant draws hover, active, focus-visible and disabled.
describe('interactionRoundLinesOf', () => {
  it('refuses the interactions the tomflix title card drew in the first round of a new part', async () => {
    const product = productOf();
    const sketch = titleCard(product);
    const load = loading({ a: interactive(['hover', 'active', 'focus-visible']), b: restOnly });

    expect(await interactionRoundLinesOf({ product, sketch, load })).toEqual([
      'INTERACTION-ROUND components/title-card a components/title-card: the first round of a new part draws only ' +
        'rest, one state per content, but it draws hover, focus-visible, active - remove them; once the user picks ' +
        'a base variant, open a second round from it with `sketch variant components/title-card <key> --from ' +
        '<picked> --round <title> --note <why>` and draw them there',
    ]);
  });

  it('demands every interaction in the round after the pick, except the ones the round drops', async () => {
    const product = productOf();
    const picked = addVariant({
      sketch: titleCard(product),
      variant: 'c',
      from: 'a',
      round: { title: 'Interaktion', lostNote: 'a is the base' },
    }) as Sketch;
    const load = loading({ a: restOnly, b: restOnly, c: interactive(['hover', 'active', 'focus-visible']) });

    expect(await interactionRoundLinesOf({ product, sketch: picked, load })).toEqual([
      'INTERACTION-ROUND components/title-card c components/title-card: round r2 draws the interactions of the ' +
        'picked base, but it lacks disabled - draw them (interactionRows or `interactions`, a disabled row), or ' +
        'drop the ones the part cannot have with `sketch round components/title-card r2 --drops disabled`',
    ]);

    const dropped = { ...picked, rounds: picked.rounds.map((round) => ({ ...round, drops: ['disabled'] })) };

    expect(await interactionRoundLinesOf({ product, sketch: dropped, load })).toEqual([]);
  });

  it('refuses the hand-written hover and active of the tomflix title card d in run 2026-12-05-1454', async () => {
    const product = productOf();
    const picked = addVariant({
      sketch: titleCard(product),
      variant: 'd',
      from: 'a',
      round: { title: 'Plakat bleibt', lostNote: 'a is the base' },
    }) as Sketch;
    const handWritten = {
      controls: { card: { kind: 'button', input: ['pointer', 'keyboard'] } },
      states: { film: {}, '4k': {}, hover: { interaction: 'hover' }, 'focus-visible': {}, active: {} },
    };
    const dropped = {
      ...picked,
      rounds: picked.rounds.map((round) => ({ ...round, drops: ['disabled'] })),
    };

    expect(await interactionRoundLinesOf({ product, sketch: dropped, load: loading({ d: handWritten }) })).toEqual([
      'INTERACTION-ROUND components/title-card d components/title-card: hover, focus-visible, active stand beside ' +
        'no rest state in a grid row, so `sketch ready` cannot compare them with rest - build them with ' +
        'interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and grid into ' +
        'definePart',
    ]);
    expect(
      await interactionRoundLinesOf({
        product,
        sketch: dropped,
        load: loading({ d: interactive(['hover', 'active', 'focus-visible']) }),
      }),
    ).toEqual([]);
  });

  it('refuses the drop of an interaction the tomflix title card d draws in run 2026-12-05-1454', async () => {
    const product = productOf();
    const picked = addVariant({
      sketch: titleCard(product),
      variant: 'd',
      from: 'a',
      round: { title: 'Plakat bleibt', lostNote: 'a is the base' },
    }) as Sketch;
    const dropped = {
      ...picked,
      rounds: picked.rounds.map((round) => ({ ...round, drops: ['hover', 'focus-visible', 'active', 'disabled'] })),
    };
    const dropLine =
      'INTERACTION-ROUND components/title-card d components/title-card: round r2 drops hover, focus-visible, ' +
      'active, but this variant draws them - a drop is for an interaction the part cannot have: remove the drop ' +
      'with `sketch round components/title-card r2 --drops disabled`, or remove the hover, focus-visible, active ' +
      'states';

    expect(
      await interactionRoundLinesOf({ product, sketch: dropped, load: loading({ d: handWrittenTitleCard() }) }),
    ).toEqual([
      dropLine,
      'INTERACTION-ROUND components/title-card d components/title-card: hover, focus-visible, active stand beside ' +
        'no rest state in a grid row, so `sketch ready` cannot compare them with rest - build them with ' +
        'interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and grid into ' +
        'definePart',
    ]);
    expect(
      await interactionRoundLinesOf({
        product,
        sketch: dropped,
        load: loading({ d: interactive(['hover', 'active', 'focus-visible']) }),
      }),
    ).toEqual([dropLine]);
  });

  it('refuses hand-written interaction states an edit of the merged title card writes beside no rest', async () => {
    const product = productOf({ mergedTitleCard: true });
    const edit = createSketch({
      product,
      sketch: { layer: 'components', name: 'title-card' },
      variants: ['a'],
    }) as Sketch;
    const merged = { controls: handWrittenTitleCard().controls, states: { film: {}, '4k': {} } };

    expect(
      await interactionRoundLinesOf({
        product,
        sketch: edit,
        load: loading({ '': merged, a: handWrittenTitleCard() }),
      }),
    ).toEqual([
      'INTERACTION-ROUND components/title-card a components/title-card: the edit writes hover, focus-visible, ' +
        'active beside no rest state in a grid row, so `sketch ready` cannot compare them with rest - build them ' +
        'with interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and grid ' +
        'into definePart',
    ]);
    forgetUnchangedStates();
    expect(
      await interactionRoundLinesOf({
        product,
        sketch: edit,
        load: loading({ '': handWrittenTitleCard(), a: handWrittenTitleCard({ filter: 'brightness(1.3)' }) }),
      }),
    ).toEqual([
      'INTERACTION-ROUND components/title-card a components/title-card: the edit writes hover, focus-visible, active beside no rest ' +
        'state in a grid row, so `sketch ready` cannot compare them with rest - build them with ' +
        'interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and grid into ' +
        'definePart',
    ]);
    forgetUnchangedStates();
    expect(
      await classify({
        product,
        sketch: edit,
        load: loading({ '': handWrittenTitleCard(), a: handWrittenTitleCard() }),
      }),
    ).toEqual({
      refusals: [],
      warnings: [
        'WARNING INTERACTION-ROUND components/title-card a components/title-card: the edit writes hover, focus-visible, ' +
          'active beside no rest state in a grid row, so `sketch ready` cannot compare them with rest - build them ' +
          'with interactionRows(rows, { interactions, force }) from `@design-system` and spread its states and grid ' +
          'into definePart (merged, components/title-card leaves these states unchanged)',
      ],
    });
  });

  it('asks for no interaction round for a part with only embedded controls', async () => {
    const product = productOf();
    const picked = addVariant({
      sketch: titleCard(product),
      variant: 'c',
      from: 'a',
      round: { title: 'Interaktion', lostNote: 'a is the base' },
    }) as Sketch;
    const load = loading({
      c: {
        ...restOnly,
        controls: { close: { kind: 'button', input: ['pointer', 'keyboard'] } },
        render: () => ({
          body: '<div><button data-et-part="components/button" data-et-control="close">Close</button></div>',
        }),
      },
    });

    expect(await interactionRoundLinesOf({ product, sketch: picked, load })).toEqual([]);
  });

  it('leaves a sketch of a part the product has alone', async () => {
    const product = productOf();
    const sketch = titleCard(product, { layer: 'elements', name: 'hero' });
    const load = loading({ a: interactive(['hover']), b: restOnly });

    expect(await interactionRoundLinesOf({ product, sketch, load })).toEqual([]);
  });
});
