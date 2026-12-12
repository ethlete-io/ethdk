import { acme, output, resetSketchMocks, write } from './sketch-command.fixtures';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { holdTargetEndOf } from './system/sketch/merged-parts';
import { findSketch, Sketch } from './system/sketch/sketch';

const sketchesOf = (target: string, product: string) => join(target, DESIGN_DIR, product, 'sketches');

describe('the SDK owner of a part sketch new opens', () => {
  afterEach(resetSketchMocks);

  // Lifecycle rule: every part is looked up in the SDK base first.
  it('looks up the SDK owner before proposing a Studio leaf, even when Studio already has an override', async () => {
    const target = acme();
    const lines = output();

    expect(await write(target, 'new', 'components/icon-button', '--variants', 'a,b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/icon-button ends in the acme-base part components/button: a gap in it is a change sketch on that part, never a copy in acme - et design sketch new components/button --product acme-base --variants a,b --by <model id>; a new part that is no button: say where it goes - general: et design sketch new components/icon-button --product acme-base --variants a,b --by <model id>; only for acme: add --product-only --reason "<why it is for acme alone>"',
    );

    expect(await write(target, 'new', 'components/button', '--variants', 'a,b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/button is the acme-base part components/button: a gap in it is a change sketch on that part, never a copy in acme - et design sketch new components/button --product acme-base --variants a,b --by <model id>; a sketch in acme that needs the change waits for it: et design sketch hold <that sketch> --until-sketch acme-base:components/button --by <model id>; only a look for acme alone: pass --override --reason "<why acme keeps its own copy>" to sketch its copy, or --into-base to fold the copy back into acme-base',
    );
    expect(existsSync(sketchesOf(target, 'acme'))).toBe(false);

    expect(
      await write(
        target,
        'new',
        'components/icon-button',
        '--variants',
        'a,b',
        '--product-only',
        '--reason',
        'only acme has icon buttons',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(lines[0]).toBe(
      'components/icon-button is for acme only (--product-only: only acme has icon buttons): it does not go into acme-base, whose components/button it ends in',
    );
  });

  // Lifecycle rule: a general new part goes into the SDK, and a gap in an SDK part is a change sketch on it, never a copy.
  it('routes a general new window control and an existing input gap to SDK sketches and creates no Studio copy', async () => {
    const target = acme();
    const lines = output();

    expect(await write(target, 'new', 'components/window-control', '--variants', 'a,b', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(
      'components/window-control is no part of acme-base: say where the new part goes - general: et design sketch new components/window-control --product acme-base --variants a,b --by <model id>; only for acme: add --product-only --reason "<why it is for acme alone>"',
    );
    expect(await write(target, 'new', 'components/card', '--variants', 'a', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain(
      'et design sketch new components/card --product acme-base --variants a --by <model id>',
    );
    expect(existsSync(sketchesOf(target, 'acme'))).toBe(false);

    expect(await write(target, 'new', 'components/window-control', '--variants', 'a,b', '--product', 'acme-base')).toBe(
      0,
    );
    expect(await write(target, 'new', 'components/card', '--variants', 'a', '--product', 'acme-base')).toBe(0);
    expect(existsSync(join(sketchesOf(target, 'acme-base'), 'components-window-control/sketch.json'))).toBe(true);
    expect(existsSync(join(sketchesOf(target, 'acme-base'), 'components-card/sketch.json'))).toBe(true);
    expect(existsSync(sketchesOf(target, 'acme'))).toBe(false);
    expect(existsSync(join(target, DESIGN_DIR, 'acme/components/card'))).toBe(false);
  });

  // Lifecycle rule: the consumer change waits until the SDK change it needs is merged.
  it('keeps a consumer sketch from ready and merge while the SDK change sketch it waits on is open, and names it', async () => {
    const target = acme();
    const lines = output();
    const hero = () =>
      findSketch({
        productDir: join(target, DESIGN_DIR, 'acme'),
        product: 'acme',
        sketch: { layer: 'elements', name: 'hero' },
      }) as Sketch;

    expect(await write(target, 'new', 'components/card', '--variants', 'a', '--product', 'acme-base')).toBe(0);
    expect(await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(0);
    expect(
      await write(target, 'hold', 'elements/hero', '--until-sketch', 'acme-base:components/card', '--product', 'acme'),
    ).toBe(0);
    expect(hero().hold).toMatchObject({
      until: 'the sketch acme-base:components/card',
      untilSketch: { target: 'components/card', product: 'acme-base' },
    });
    expect(holdTargetEndOf(hero())).toBeNull();

    const waits =
      'elements/hero is held until: the sketch acme-base:components/card - make the change, then run `et design sketch release elements/hero --by <name>`';

    expect(await write(target, 'ready', 'elements/hero', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(waits);
    expect(await write(target, 'merge', 'elements/hero', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toBe(waits);

    expect(await write(target, 'discard', 'components/card', '--reason', 'dropped', '--product', 'acme-base')).toBe(0);
    expect(holdTargetEndOf(hero())).toBe('discarded');
  });
});

describe('the SDK base lookup of sketch sub-part and sketch target add, and the reason of an escape', () => {
  afterEach(resetSketchMocks);

  const sketchOf = (target: string, layer: 'components' | 'elements', name: string) =>
    findSketch({ productDir: join(target, DESIGN_DIR, 'acme'), product: 'acme', sketch: { layer, name } }) as Sketch;

  // Lifecycle rule: every part is looked up in the SDK base first, also a sub-part a sketch marks.
  it('refuses a sub-part that ends in a base part, names the base command, and keeps a product-only reason', async () => {
    const target = acme();
    const lines = output();

    expect(await write(target, 'new', 'elements/hero', '--variants', 'a', '--note', 'n', '--product', 'acme')).toBe(0);
    expect(
      await write(target, 'sub-part', 'elements/hero', 'components/hero-card', '--variant', 'a', '--product', 'acme'),
    ).toBe(1);
    expect(lines.pop()).toContain(
      'components/hero-card ends in the acme-base part components/card: a gap in it is a change sketch on that part, never a copy in acme - et design sketch new components/card --product acme-base --variants a,b,c --by <model id>',
    );
    expect(sketchOf(target, 'elements', 'hero').variantInfo['a']?.subParts).toBeUndefined();

    expect(
      await write(
        target,
        'sub-part',
        'elements/hero',
        'components/hero-card',
        '--variant',
        'a',
        '--product-only',
        '--reason',
        'only the hero shows it',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(sketchOf(target, 'elements', 'hero').ownership).toEqual([
      { kind: 'product-only', reason: 'only the hero shows it', parts: ['components/hero-card'] },
    ]);
  });

  // Lifecycle rule: a gap in an SDK part is a change sketch on that part, also when target add brings it in.
  it('refuses a target add of a base part without --override and keeps each override reason', async () => {
    const target = acme();
    const lines = output();
    const reason = 'acme keeps its own button';

    expect(
      await write(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        reason,
        '--variants',
        'a',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(await write(target, 'target', 'add', 'components/button', 'components/card', '--product', 'acme')).toBe(1);
    expect(lines.pop()).toContain(
      'components/card is the acme-base part components/card: a gap in it is a change sketch on that part, never a copy in acme - et design sketch new components/card --product acme-base --variants a --by <model id>',
    );
    expect(sketchOf(target, 'components', 'button').targets).toEqual(['components/button']);

    expect(
      await write(
        target,
        'target',
        'add',
        'components/button',
        'components/card',
        '--override',
        '--reason',
        'acme cards stay square',
        '--product',
        'acme',
      ),
    ).toBe(0);
    expect(sketchOf(target, 'components', 'button').ownership).toEqual([
      { kind: 'override', reason, parts: ['components/button'] },
      { kind: 'override', reason: 'acme cards stay square', parts: ['components/card'] },
    ]);
  });

  // Lifecycle rule: an escape from the SDK base needs a reason, and its refusal names the base part and the base command.
  it('refuses --override and --product-only without a reason and names the base part and the base command', async () => {
    const target = acme();
    const lines = output();

    expect(await write(target, 'new', 'components/button', '--override', '--variants', 'a', '--product', 'acme')).toBe(
      1,
    );
    expect(lines.pop()).toMatch(
      /^--override needs --reason "<why it stays in acme>" - without it: components\/button is the acme-base part components\/button: .* et design sketch new components\/button --product acme-base --variants a --by <model id>;/u,
    );
    expect(
      await write(target, 'new', 'components/icon-button', '--product-only', '--variants', 'a,b', '--product', 'acme'),
    ).toBe(1);
    expect(lines.pop()).toMatch(
      /^--product-only needs --reason "<why it stays in acme>" - without it: components\/icon-button ends in the acme-base part components\/button: .* et design sketch new components\/button --product acme-base --variants a,b --by <model id>;/u,
    );
    expect(existsSync(sketchesOf(target, 'acme'))).toBe(false);
  });

  // Lifecycle rule: a change to a merged part is an edit sketch; sketch new opens only a new part.
  it('refuses sketch new on a merged part of a Studio v2 product that wraps an SDK part and names the edit command', async () => {
    const target = acme();
    const lines = output();
    const card = join(target, DESIGN_DIR, 'acme/components/poster-card');

    mkdirSync(card, { recursive: true });
    writeFileSync(join(card, 'direction.component.ts'), 'export default class PosterCard {}\n');
    writeFileSync(
      join(target, DESIGN_DIR, 'acme/merged.json'),
      JSON.stringify({ 'components/poster-card': { variant: 'a', round: 'r1', decidedBy: 'user' } }),
    );

    for (const variants of ['a', 'a,b,c']) {
      expect(await write(target, 'new', 'components/poster-card', '--variants', variants, '--product', 'acme')).toBe(1);
      expect(lines.pop()).toBe(
        'components/poster-card is a merged part of acme: a change to it is an edit sketch, with one variant when nothing is to choose - node node_modules/.ethlete-studio/sketch-agent.mjs edit --product acme --part components/poster-card [--way fix|directions]; sketch new opens only a new part',
      );
    }

    expect(existsSync(sketchesOf(target, 'acme'))).toBe(false);
  });
});
