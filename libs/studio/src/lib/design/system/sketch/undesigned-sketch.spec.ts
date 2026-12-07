import { originOf } from '../write-origin';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { runInNewContext } from 'vm';
import { describe, expect, it, vi } from 'vitest';
import { readConfig } from '../../design-config';
import { checkSystemRendered } from '../check-system';
import { droppedPropProblemsOf } from '../dropped-props';
import { commitAll, initGitRepo } from '../git-repo.fixtures';
import { Problem } from '../problem';
import { resolveProduct } from '../resolve-product';
import { mergeSketch } from './merge';
import { recordMerged } from './merged-parts';
import { createSketch, decideSketch, listSketches, markSketchReady, Sketch, variantDirOf } from './sketch';
import { openPointsText } from '../open-points';
import { partPointsOf, readOpenPoints } from '../read-open-points';
import { undesignedLiveProblemOf } from '../live-compare';
import {
  BUILT_VARIANT,
  openUndesignedSketch,
  openUndesignedSketches,
  withoutWaitingUndesigned,
} from './undesigned-sketch';

const HERO = 'elements/hero';
const BRANCH = '@if (!film().title)';
const MISSING = { state: 'untitled', props: { film: { title: '' } } };
const PICTURE = Buffer.from('built look');

const acme = (heroEdit?: (source: string) => string) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-undesigned-sketch-'));

  cpSync(join(__dirname, '..', '__fixtures__'), target, { recursive: true });
  if (heroEdit) {
    const hero = join(resolveAcme(target).dir, HERO, 'hero.ts');

    writeFileSync(hero, heroEdit(readFileSync(hero, 'utf8')));
  }
  writeFileSync(join(target, '.prettierrc'), '{ "singleQuote": true }');
  recordMerged({ product: resolveAcme(target), parts: [HERO] });
  initGitRepo(target, 'base');

  return target;
};

const resolveAcme = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const hit = (target: string, missing: Problem['missing'] | null = MISSING): Problem => ({
  rule: 'STATE-UNDESIGNED',
  file: join(resolveAcme(target).dir, HERO, 'hero.ts'),
  message: `${BRANCH} in hero.component.ts renders something no design state draws`,
  at: BRANCH,
  ...(missing ? { missing } : {}),
});

const sketchesOf = (target: string) =>
  listSketches({ productDir: resolveAcme(target).dir, product: 'acme' }).filter(
    (sketch): sketch is Sketch => typeof sketch !== 'string',
  );

const WINTER_PART = 'elements/studio-menu';
const WINTER_BRANCH = '@if (winter() && !busy())';
const WINTER_COMPONENT = 'apps/ethlete-studio/src/app/design-parts/studio-menu/studio-menu.component.ts';
const WINTER_MISSING = { state: 'winter', props: { open: false, winter: true, busy: false } };

const WINTER_COMPONENT_SOURCE = `import { booleanAttribute, Component, input } from '@angular/core';

@Component({
  selector: 'ethlete-studio-menu',
  templateUrl: './studio-menu.component.html',
})
export class StudioMenuComponent {
  public open = input(false, { transform: booleanAttribute });
  public busy = input(false, { transform: booleanAttribute });
  public winter = input(false, { transform: booleanAttribute });
}
`;
const WINTER_COMPONENT_TEMPLATE = `<svg>
  @if (winter() && !busy()) {
    <g data-studio-snow-flakes></g>
  }
  @if (busy()) {
    <g data-studio-busy></g>
  }
</svg>
`;

const winterPart = (covered = true) => {
  const target = acme();
  const dir = join(resolveAcme(target).dir, WINTER_PART);

  mkdirSync(dir, { recursive: true });
  mkdirSync(join(target, dirname(WINTER_COMPONENT)), { recursive: true });
  writeFileSync(join(target, WINTER_COMPONENT), WINTER_COMPONENT_SOURCE);
  writeFileSync(join(target, WINTER_COMPONENT.replace(/\.ts$/u, '.html')), WINTER_COMPONENT_TEMPLATE);

  writeFileSync(
    join(dir, 'studio-menu.ts'),
    `import { definePart } from '@design-system';
export default definePart({
  note: '',
  implements: '${WINTER_COMPONENT}',
  states: { closed: { open: false }, busy: { busy: true }, 'studio-menu.winter': { open: false, winter: ${covered} } },
  describe: { closed: 'The closed menu.', busy: 'The menu while busy.', 'studio-menu.winter': 'The winter logo.' },
  render: () => ({ body: '<div>Studio</div>', styles: '' }),
});`,
  );
  const product = resolveAcme(target);

  recordMerged({ product, parts: [WINTER_PART] });
  commitAll(target, 'merged Studio menu winter state');

  return { target, product };
};

const winterSketch = (covered = true) => {
  const { target, product } = winterPart(covered);
  const sketch = openUndesignedSketch({
    target,
    product,
    part: WINTER_PART,
    branch: WINTER_BRANCH,
    missing: WINTER_MISSING,
    picture: PICTURE,
  });

  if (typeof sketch === 'string') throw new Error(sketch);

  return { target, sketch };
};

const checkWinter = (target: string) =>
  checkSystemRendered({
    target,
    config: readConfig(target) ?? {},
    products: ['acme'],
    part: WINTER_PART,
    chromiumOf: async () => null,
  });

describe('design check (B1080)', () => {
  it('closes the Studio menu winter auto-sketch once the merged state takes its branch', async () => {
    const { target, sketch } = winterSketch();

    expect(existsSync(sketch.dir)).toBe(true);
    await checkWinter(target);

    expect(existsSync(sketch.dir)).toBe(false);
  }, 30_000);

  it('keeps the sketch while the winter state does not take the branch', async () => {
    const { target, sketch } = winterSketch(false);

    await checkWinter(target);

    expect(existsSync(sketch.dir)).toBe(true);
  }, 30_000);

  it.each([
    ['an edit to built', (sketch: Sketch) => writeFileSync(join(variantDirOf(sketch, BUILT_VARIANT), 'draft.ts'), '')],
    ['another variant', (sketch: Sketch) => mkdirSync(variantDirOf(sketch, 'a'))],
    [
      'a decision',
      (sketch: Sketch) =>
        decideSketch({ sketch, decision: { kind: 'pick', variant: BUILT_VARIANT, ...originOf('spec') } }),
    ],
  ])(
    'keeps a winter sketch with %s even when its branch is covered',
    async (_label, addWork) => {
      const { target, sketch } = winterSketch();

      addWork(sketch);
      await checkWinter(target);

      expect(existsSync(sketch.dir)).toBe(true);
    },
    30_000,
  );

  it('opens the auto-sketch of an undrawn branch with the built look, as the design serve slow runner does', async () => {
    const { target } = winterPart(false);
    const shootBuilt = vi.fn(async () => PICTURE);

    await checkSystemRendered({
      target,
      config: readConfig(target) ?? {},
      products: ['acme'],
      part: WINTER_PART,
      chromiumOf: async () => null,
      shootBuilt,
    });

    expect(shootBuilt).toHaveBeenCalledWith(
      expect.objectContaining({ part: WINTER_PART, branch: WINTER_BRANCH, state: WINTER_MISSING.state }),
    );
    expect(sketchesOf(target).map(({ targets }) => targets)).toEqual([[WINTER_PART]]);
  }, 30_000);

  it('skips a background finding if the winter state takes the branch by the time the shot returns', async () => {
    const { target, product } = winterPart(false);
    const file = join(product.dir, WINTER_PART, 'studio-menu.ts');
    const config = readConfig(target) ?? {};
    const problems = await droppedPropProblemsOf({ target, config, product, part: WINTER_PART });
    const finding = problems.find(({ rule, at }) => rule === 'STATE-UNDESIGNED' && at === WINTER_BRANCH);
    const log = vi.fn();

    if (!finding?.missing) throw new Error('the initial design must report a missing winter branch');

    await openUndesignedSketches({
      target,
      product,
      problems: [finding],
      shoot: async () => {
        writeFileSync(file, readFileSync(file, 'utf8').replace('winter: false', 'winter: true'));
        recordMerged({ product, parts: [WINTER_PART] });
        commitAll(target, 'winter state now takes the branch');

        return PICTURE;
      },
      log,
    });

    expect(sketchesOf(target)).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('because the design now covers it'));
  }, 30_000);
});

describe('openUndesignedSketch (B251b)', () => {
  it('opens <part>@<state> with the built look as its variant: the state declared, drawn as the app picture', () => {
    const target = acme();
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const built = join(sketch.dir, BUILT_VARIANT, HERO);

    expect(sketch.target).toBe(`${HERO}@untitled`);
    expect(sketch.variants).toEqual([BUILT_VARIANT]);
    expect(sketch.undesigned).toEqual([BRANCH]);
    expect(readFileSync(join(built, 'hero.ts'), 'utf8')).toContain(`'untitled': ${JSON.stringify(MISSING.props)}`);
    expect(readFileSync(join(built, 'untitled.built.ts'), 'utf8')).toContain(
      `data:image/png;base64,${PICTURE.toString('base64')}`,
    );
  });

  it('wraps a part that already declares Props and states into a variant the design server can transform', async () => {
    const target = acme(
      (source) =>
        `${source.replace('export type HeroProps', 'type Props = { film: Film };\nexport type HeroProps')}\nexport const states = {};\n`,
    );
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const file = join(sketch.dir, BUILT_VARIANT, HERO, 'hero.ts');

    const { transformWithOxc } = await import('vite');
    await expect(transformWithOxc(readFileSync(file, 'utf8'), file)).resolves.toBeDefined();
  });

  it('only shows the app picture for the captured state when another state has the same inputs', async () => {
    const target = acme(
      () => `
      export default definePart({
        states: { existing: ${JSON.stringify(MISSING.props)} },
        render: () => ({ body: '<p>Existing design</p>', styles: '' }),
      });
    `,
    );
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const file = join(sketch.dir, BUILT_VARIANT, HERO, 'hero.ts');
    const source = readFileSync(file, 'utf8').replace(/^import .*;$/mu, "const builtPicture = 'app.png';");
    const { transformWithOxc } = await import('vite');
    const { code } = await transformWithOxc(source.replace('export default ', 'part = '), file);
    const context = { definePart: (part: unknown) => part, part: undefined };

    runInNewContext(code, context);

    const part = context.part as unknown as {
      states: Record<string, object>;
      render: (props: object) => { body: string };
    };

    expect(part.render(part.states['existing'] ?? {}).body).toBe('<p>Existing design</p>');
    expect(part.render(part.states['untitled'] ?? {}).body).toContain('src="app.png"');
  });

  it('shows the app picture for a copy of the captured inputs, as a frame with ?props= passes them', async () => {
    const target = acme(
      () => `
      export default definePart({
        states: { existing: { film: { title: 'Arrival' } } },
        render: () => ({ body: '<p>Existing design</p>', styles: '' }),
      });
    `,
    );
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const file = join(sketch.dir, BUILT_VARIANT, HERO, 'hero.ts');
    const source = readFileSync(file, 'utf8').replace(/^import .*;$/mu, "const builtPicture = 'app.png';");
    const { transformWithOxc } = await import('vite');
    const { code } = await transformWithOxc(source.replace('export default ', 'part = '), file);
    const context = { definePart: (part: unknown) => part, part: undefined };

    runInNewContext(code, context);

    const part = context.part as unknown as {
      states: Record<string, object>;
      render: (props: object) => { body: string };
    };

    expect(part.render(JSON.parse(JSON.stringify(part.states['untitled']))).body).toContain('src="app.png"');
  });

  it('lets the hit wait while the sketch is open, and fails it again once the sketch has a pick', () => {
    const target = acme();
    const product = resolveAcme(target);
    const sketch = openUndesignedSketch({
      target,
      product,
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;

    expect(withoutWaitingUndesigned(product, [hit(target)])).toEqual([]);
    expect(withoutWaitingUndesigned(product, [{ ...hit(target), at: '@if (other())' }])).toHaveLength(1);

    decideSketch({ sketch, decision: { kind: 'pick', variant: BUILT_VARIANT, ...originOf('spec') } });

    expect(withoutWaitingUndesigned(resolveAcme(target), [hit(target)])).toHaveLength(1);
  });

  it('declares the state in the part once the pick of the built look merges', () => {
    const target = acme();
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const picked = decideSketch({
      sketch,
      decision: { kind: 'pick', variant: BUILT_VARIANT, ...originOf('spec') },
    }) as Sketch;

    mergeSketch({ target, config: readConfig(target) ?? {}, product: resolveAcme(target), sketch: picked });

    const heroDir = join(resolveAcme(target).dir, HERO);

    expect(readFileSync(join(heroDir, 'hero.ts'), 'utf8')).toMatch(/untitled'?: \{ film: \{ title: '' \} \}/u);
    expect(existsSync(join(heroDir, 'untitled.built.ts'))).toBe(true);
  });
});

describe('built placeholder (B251)', () => {
  const mergedBuilt = () => {
    const target = acme();
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;
    const picked = decideSketch({ sketch, decision: { kind: 'pick', variant: BUILT_VARIANT, ...originOf('spec') } });

    mergeSketch({ target, config: readConfig(target) ?? {}, product: resolveAcme(target), sketch: picked as Sketch });

    return target;
  };

  it('leaves the merged state of a built pick as one redraw open point', () => {
    const target = mergedBuilt();
    const points = partPointsOf(readOpenPoints(resolveAcme(target)), HERO);

    expect(points).toContainEqual({ kind: 'redraw', state: MISSING.state });
    expect(openPointsText('acme', readOpenPoints(resolveAcme(target))).join('\n')).toMatch(
      new RegExp(`${HERO}: .*state untitled shows the app picture as a placeholder - redraw it in a sketch`, 'u'),
    );
  });

  it('clears the redraw point once a merged sketch draws the state for real', () => {
    const target = mergedBuilt();

    commitAll(target, 'built placeholder');
    expect(partPointsOf(readOpenPoints(resolveAcme(target)), HERO)).toContainEqual({
      kind: 'redraw',
      state: MISSING.state,
    });

    const redrawn = createSketch({
      product: resolveAcme(target),
      sketch: { layer: 'elements', name: 'hero', sketch: 'untitled-drawn' },
      variants: ['a'],
    }) as Sketch;
    const drawn = join(variantDirOf(redrawn, 'a'), HERO, 'hero.ts');

    const fixture = join(__dirname, '..', '__fixtures__', '.ethlete', 'design', 'acme', HERO, 'hero.ts');

    writeFileSync(
      drawn,
      readFileSync(fixture, 'utf8')
        .replace("default: { film: films[0] ?? { title: '' } }", `$&, untitled: ${JSON.stringify(MISSING.props)}`)
        .replace("check its title.' },", "check its title.', untitled: 'A film without a title.' },"),
    );
    const ready = markSketchReady({ checkout: target, sketch: redrawn }) as Sketch;
    const picked = decideSketch({ sketch: ready, decision: { kind: 'pick', variant: 'a', ...originOf('spec') } });

    expect(
      mergeSketch({ target, config: readConfig(target) ?? {}, product: resolveAcme(target), sketch: picked as Sketch }),
    ).toEqual(expect.any(Array));

    expect(readFileSync(join(resolveAcme(target).dir, HERO, 'hero.ts'), 'utf8')).toContain('untitled:');
    expect(partPointsOf(readOpenPoints(resolveAcme(target)), HERO)).not.toContainEqual(
      expect.objectContaining({ kind: 'redraw' }),
    );
  });
});

describe('openUndesignedSketches (B251b)', () => {
  it('shoots and opens one sketch per hit with a missing state, once, and names a hit it cannot take', async () => {
    const target = acme();
    const shoot = vi.fn(async () => PICTURE);
    const log = vi.fn();
    const run = () =>
      openUndesignedSketches({
        target,
        product: resolveAcme(target),
        problems: [hit(target), { ...hit(target, null), at: '@if (other())' }],
        shoot,
        log,
      });

    await run();
    await run();

    expect(shoot).toHaveBeenCalledTimes(1);
    expect(shoot).toHaveBeenCalledWith(
      expect.objectContaining({ part: HERO, state: 'untitled', props: MISSING.props }),
    );
    expect(sketchesOf(target).map((sketch) => sketch.target)).toEqual([`${HERO}@untitled`]);
    expect(sketchesOf(target).map((sketch) => sketch.createdBy?.cmd)).toEqual(['design check (undrawn branch)']);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('@if (other())'));
  });
});

describe('undesignedLiveProblemOf (B251b)', () => {
  const live = (target: string) =>
    undesignedLiveProblemOf({
      product: resolveAcme(target),
      part: HERO,
      state: 'no-title',
      design: MISSING.state,
      states: { default: {} },
    });

  it('fails a live state naming a missing design state, and waits while <part>@<state> is open', () => {
    const target = acme();

    expect(live(target)).toContain('STATE-UNDESIGNED: the app state "no-title"');

    createSketch({
      product: resolveAcme(target),
      sketch: { layer: 'elements', name: 'hero', sketch: MISSING.state },
      variants: ['a'],
    });

    expect(live(target)).toBeNull();
  });

  it('waits on the sketch the slow runner opened for the branch, until its pick', () => {
    const target = acme();
    const sketch = openUndesignedSketch({
      target,
      product: resolveAcme(target),
      part: HERO,
      branch: BRANCH,
      missing: MISSING,
      picture: PICTURE,
    }) as Sketch;

    expect(live(target)).toBeNull();

    decideSketch({ sketch, decision: { kind: 'pick', variant: BUILT_VARIANT, ...originOf('spec') } });

    expect(live(target)).toContain('STATE-UNDESIGNED');
  });
});
