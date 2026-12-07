import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from './design-config';
import { designSketch } from './sketch-command';
import {
  CONFIG,
  opened,
  SHELL_USING_TAB_BAR,
  TAB_BAR_USING_TAB_ICON,
  TAB_ICON_SOURCE,
  tabBarSource,
  tomflixShellAndTabBar,
  write,
} from './open-sub-part.fixtures';
import { resolveProduct } from './system/resolve-product';
import { typecheckVariant, variantProblemsOf } from './system/sketch/check-sketches';
import { discardSketch } from './system/sketch/discard-sketch';
import { mergeRefusalOf, mergeSketch } from './system/sketch/merge';
import {
  chooseDirection,
  createSketch,
  decideSketch,
  findSketch,
  markSketchReady,
  mergeVariantOf,
  parseTarget,
  sharedDirOf,
  Sketch,
  SketchTarget,
  variantDirOf,
  writeSketchFile,
} from './system/sketch/sketch';
import { newPartAlternativesProblemOf } from './system/sketch/several-variants';
import { chooseSeed, seedChoiceProblemOf, subSketchProblemOf } from './system/sketch/sub-sketches';
import { createSystemModules, productModuleIdOf } from './system/system-modules';
import { originOf } from './system/write-origin';

const reread = (target: string, key: string): Sketch => {
  const parsed = parseTarget(key);
  const found =
    typeof parsed === 'string'
      ? null
      : findSketch({ productDir: join(target, DESIGN_DIR, 'tomflix'), product: 'tomflix', sketch: parsed });

  if (!found || typeof found === 'string') throw new Error(`no sketch on ${key}`);

  return found;
};

// Tom 06.12. (Q22): a part of another open sketch is picked before a composition may import it, so B720's clean check became the OPEN-PART refusal.
const STILL_A_SKETCH = 'components/tab-bar is still a sketch; it is picked first';

describe('a composition sketch that uses a part of another open sketch', () => {
  // The tomflix shell draws the new tab bar of the open components/tab-bar sketch in the variant its agent recommends; check refuses the import until the user picks it.
  it('draws the new part from the variant the open sketch recommends', () => {
    const { target, product, shell, tabBar } = tomflixShellAndTabBar({ recommend: 'b' });
    const system = createSystemModules({ target, config: { products: { tomflix: CONFIG } } });
    const shellFile = resolve(variantDirOf(shell, 'a'), 'elements/shell-app/shell-app.ts');
    const resolved = system.resolveId(
      '@system/components/tab-bar',
      productModuleIdOf({ file: shellFile, product: 'tomflix', sketch: { target: shell.target, variant: 'a' } }),
    );

    expect(resolved).toBe(
      productModuleIdOf({
        file: resolve(variantDirOf(tabBar, 'b'), 'components/tab-bar/tab-bar.ts'),
        product: 'tomflix',
        sketch: { target: 'components/tab-bar', variant: 'b' },
      }),
    );
    expect(
      variantProblemsOf({ product: product(), sketch: shell }).flatMap(({ problems }) =>
        problems.map((p) => p.message),
      ),
    ).toEqual(shell.variants.map(() => STILL_A_SKETCH));
  });

  // The lent tab bar draws a tab icon that is new in a third open sketch: the shell draws both; check refuses only its own import.
  it('draws a part the lent part imports from the open sketch that holds it', () => {
    const { target, product, shell, tabBar } = tomflixShellAndTabBar({ recommend: 'a' });
    const tabIcon = opened(product(), 'components/tab-icon');

    for (const variant of tabIcon.variants)
      write(
        resolve(variantDirOf(tabIcon, variant), 'components/tab-icon/tab-icon.ts'),
        TAB_ICON_SOURCE.replace('NAME', variant),
      );
    writeSketchFile({ ...tabIcon, recommended: 'b' }, { base: tabIcon });
    write(resolve(variantDirOf(tabBar, 'a'), 'components/tab-bar/tab-bar.ts'), TAB_BAR_USING_TAB_ICON);

    const system = createSystemModules({ target, config: { products: { tomflix: CONFIG } } });
    const lentBar = system.resolveId(
      '@system/components/tab-bar',
      productModuleIdOf({
        file: resolve(variantDirOf(shell, 'a'), 'elements/shell-app/shell-app.ts'),
        product: 'tomflix',
        sketch: { target: shell.target, variant: 'a' },
      }),
    );

    expect(system.resolveId('@system/components/tab-icon', lentBar ?? '')).toBe(
      productModuleIdOf({
        file: resolve(variantDirOf(tabIcon, 'b'), 'components/tab-icon/tab-icon.ts'),
        product: 'tomflix',
        sketch: { target: 'components/tab-icon', variant: 'b' },
      }),
    );
    expect(
      variantProblemsOf({ product: product(), sketch: reread(target, shell.target) }).flatMap(({ problems }) =>
        problems.map((problem) => problem.message),
      ),
    ).toEqual(shell.variants.map(() => STILL_A_SKETCH));
    expect(
      typecheckVariant({ target, product: product(), sketch: reread(target, shell.target), variant: 'a' }),
    ).toEqual({
      kind: 'ok',
    });
  }, 120_000);

  // A new part of another open sketch is refused whether or not that sketch recommends a variant.
  it('refuses the import while the open sketch recommends no variant', () => {
    const { product, shell } = tomflixShellAndTabBar({});
    const messages = variantProblemsOf({ product: product(), sketch: shell }).flatMap(({ problems }) =>
      problems.map((problem) => problem.message),
    );

    expect(messages).toEqual(shell.variants.map(() => STILL_A_SKETCH));
  });

  // A picked shell variant that still draws the tab bar from its open sketch cannot merge before the tab bar does.
  it('refuses the merge of the composition before the sketch it borrows from', () => {
    const { target, product, shell } = tomflixShellAndTabBar({ recommend: 'a' });
    const picked = {
      ...shell,
      status: 'ready' as const,
      decision: { kind: 'pick' as const, variant: 'a', decidedAt: new Date().toISOString() },
    };

    writeSketchFile(picked, { base: shell });

    expect(mergeRefusalOf({ product: product(), sketch: reread(target, shell.target) })).toBe(
      'elements/shell-app variant a uses components/tab-bar from the open sketch on components/tab-bar - merge that sketch first',
    );
  });
});

const SDK_BUTTON = resolve(__dirname, '../../../../../.ethlete/design/sdk/components/button');
const INSTALLED = 'node_modules/@ethlete/components/design';

const BUTTON_KIT_SOURCE = `export const tfButton = (label: string) => \`<button class="tf-button">\${label}</button>\`;
`;

const TF_BUTTON_SOURCE = `import { definePart, drawing } from '@design-system';
import { tfButton } from '@shared/button-kit';

type Props = Record<string, never>;

export { tfButton };

export default definePart<Props>({
  note: 'Der Tomflix-Knopf.',
  states: { abspielen: {} },
  describe: { abspielen: 'The play button; check that it reads as the main action.' },
  render: () => drawing({ body: tfButton('Abspielen'), styles: '' }),
});
`;

const HERO_DATA_SOURCE = `import { tfButton } from '@system/components/button';

export const heroActions = () => tfButton('Abspielen');
`;

const HERO_STUB_SOURCE = `import { definePart, drawing } from '@design-system';

type Props = Record<string, never>;

export default definePart<Props>({
  note: '',
  states: { default: {} },
  describe: { default: '' },
  render: () => drawing({ body: '<div class="hero">hero</div>', styles: '' }),
});
`;

const HERO_USING_TF_BUTTON = `import { definePart, drawing } from '@design-system';
import { tfButton } from '@system/components/button';

type Props = Record<string, never>;

export default definePart<Props>({
  note: 'Szenenbild mit Titel und Knopf.',
  states: { dune: {} },
  describe: { dune: 'The hero of Dune with its play button; check that the button stands out.' },
  render: () => drawing({ body: \`<section class="tf-hero">\${tfButton('Abspielen')}</section>\`, styles: '' }),
});
`;

const heroOverTfButton = ({ recommend }: { recommend?: string }) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-open-override-'));
  const config = { styles: [], base: '@ethlete/components', schemes: ['dark' as const] };

  write(join(target, DESIGN_DIR, 'config.json'), JSON.stringify({ products: { tomflix: config } }));
  mkdirSync(join(target, DESIGN_DIR, 'tomflix'), { recursive: true });
  cpSync(SDK_BUTTON, join(target, INSTALLED, 'sdk/components/button'), { recursive: true });
  write(
    join(target, INSTALLED, 'config.json'),
    JSON.stringify({ products: { sdk: { presets: { desktop: { width: 1440 } } } } }),
  );

  const product = () => resolveProduct({ target, name: 'tomflix', config });
  const parsed = parseTarget('components/button');
  const button =
    typeof parsed === 'string'
      ? parsed
      : createSketch({ product: product(), sketch: parsed, variants: ['a', 'b'], merge: 'override' });

  if (typeof button === 'string') throw new Error(button);

  for (const variant of button.variants)
    write(resolve(variantDirOf(button, variant), 'components/button/button.ts'), TF_BUTTON_SOURCE);
  write(resolve(sharedDirOf(button), 'button-kit.ts'), BUTTON_KIT_SOURCE);
  writeSketchFile({ ...button, recommended: recommend }, { base: button });

  const hero = opened(product(), 'elements/hero');

  write(resolve(variantDirOf(hero, 'a'), 'elements/hero/hero.ts'), HERO_USING_TF_BUTTON);
  write(resolve(variantDirOf(hero, 'b'), 'elements/hero/hero.ts'), HERO_STUB_SOURCE);
  write(resolve(sharedDirOf(hero), 'hero-data.ts'), HERO_DATA_SOURCE);

  return { target, config, product, button, hero };
};

describe('a composition sketch that uses an SDK part another open sketch overrides', () => {
  // Client run 0236: hero variant a and the hero's shared data import tfButton from the open override sketch of the SDK button, which recommends a and builds it in its own shared folder; variant b is still a stub.
  it('draws the override from the variant the open sketch recommends', () => {
    const { target, config, product, button, hero } = heroOverTfButton({ recommend: 'a' });
    const system = createSystemModules({ target, config: { products: { tomflix: config } } });

    expect(
      system.resolveId(
        '@system/components/button',
        productModuleIdOf({
          file: resolve(variantDirOf(hero, 'a'), 'elements/hero/hero.ts'),
          product: 'tomflix',
          sketch: { target: hero.target, variant: 'a' },
        }),
      ),
    ).toBe(
      productModuleIdOf({
        file: resolve(variantDirOf(button, 'a'), 'components/button/button.ts'),
        product: 'tomflix',
        sketch: { target: 'components/button', variant: 'a' },
      }),
    );
    for (const variant of hero.variants)
      expect(typecheckVariant({ target, product: product(), sketch: reread(target, hero.target), variant })).toEqual({
        kind: 'ok',
      });
  }, 120_000);

  // Before the button agent recommends a variant, the hero check names the command instead of a bare TS2614 against the SDK button.
  it('names sketch recommend while the override sketch recommends no variant', () => {
    const { product, hero } = heroOverTfButton({});
    const messages = variantProblemsOf({ product: product(), sketch: hero }).flatMap(({ problems }) =>
      problems.map((problem) => problem.message),
    );

    expect(messages).toContain(
      'components/button is drawn in the open sketch on components/button, which recommends no variant - run design sketch recommend components/button --variant <key> --by <model id>',
    );
  }, 120_000);
});

describe('a composition sketch whose variants differ in a sub-part', () => {
  // Each tomflix shell variant drawing its own tab bar fails the check, which names the fix: change the tab bar in its own sketch.
  it('rejects variants that hold different copies of a part below the composition', () => {
    const target = mkdtempSync(join(tmpdir(), 'cli-sub-part-differs-'));

    write(join(target, DESIGN_DIR, 'config.json'), JSON.stringify({ products: { tomflix: CONFIG } }));
    mkdirSync(join(target, DESIGN_DIR, 'tomflix'), { recursive: true });

    const product = () => resolveProduct({ target, name: 'tomflix', config: CONFIG });
    const shell = opened(product(), 'elements/shell-app');

    for (const [variant, label] of [
      ['a', 'section'],
      ['b', 'section.toUpperCase()'],
    ] as const) {
      write(resolve(variantDirOf(shell, variant), 'elements/shell-app/shell-app.ts'), SHELL_USING_TAB_BAR);
      write(resolve(variantDirOf(shell, variant), 'components/tab-bar/tab-bar.ts'), tabBarSource(label));
    }

    const messages = variantProblemsOf({ product: product(), sketch: shell }).map(({ variant, problems }) => ({
      variant,
      messages: problems.map((problem) => problem.message),
    }));
    const differs =
      "the variants of elements/shell-app differ in components/tab-bar - a composition's variants differ only in arrangement: change components/tab-bar in a sketch of its own and import it as @system/components/tab-bar";

    const unmarked = (variant: string) =>
      `variant ${variant} builds components/tab-bar, a new part it does not mark - mark it with design sketch sub-part elements/shell-app components/tab-bar --variant ${variant} --by <model id>`;

    expect(messages).toEqual([
      { variant: 'a', messages: [differs, unmarked('a')] },
      { variant: 'b', messages: [differs, unmarked('b')] },
    ]);
  });
});

const subSketchAcme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-sub-sketches-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });
  writeFileSync(join(target, '.prettierignore'), '*\n');

  return target;
};

describe('the sub-sketches of a sketch', () => {
  afterEach(() => vi.restoreAllMocks());

  // Lifecycle rule 7: sub-sketches open leaves-first, and each merges alone before its parent is worked out.
  it('creates pending child sketches leaf-first and allows parent work only after each dependency is separately merged, keeping the parent blocked after a discard', async () => {
    const target = subSketchAcme();
    const lines: string[] = [];
    const productDir = join(target, DESIGN_DIR, 'acme');
    const product = () =>
      resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const sketchOn = (key: string) =>
      findSketch({ productDir, product: 'acme', sketch: parseTarget(key) as SketchTarget });
    const open = (key: string) => sketchOn(key) as Sketch;
    const cli = (...argv: string[]) =>
      designSketch({
        target,
        argv: [...argv, '--product', 'acme', '--by', 'claude-opus-5-5'],
        invocation: 'et design',
      });
    const button = ['new', 'components/button', '--override', '--reason', 'own look', '--variants', 'a'];
    const mergeAlone = (key: string) => {
      const ready = markSketchReady({ checkout: target, sketch: open(key) }) as Sketch;
      const picked = decideSketch({ sketch: ready, decision: { kind: 'pick', variant: 'a', ...originOf('designer') } });

      return mergeSketch({ target, config: readConfig(target) ?? {}, product: product(), sketch: picked as Sketch });
    };

    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));

    expect(await cli('new', 'pages/home', '--variants', 'a,b')).toBe(0);
    markSketchReady({ checkout: target, sketch: open('pages/home') });
    expect(await cli('new', 'elements/hero', '--variants', 'a', '--for', 'pages/home')).toBe(1);
    expect(lines.at(-1)).toBe(
      'pages/home explores a, b - the user chooses its direction first, and each sub-sketch starts with that look',
    );
    expect(sketchOn('elements/hero')).toBeNull();

    chooseDirection({ sketch: open('pages/home'), variant: 'a', origin: originOf('designer') });
    expect(await cli('new', 'elements/hero', '--variants', 'a', '--for', 'pages/home')).toBe(0);
    expect(await cli(...button, '--for', 'elements/hero')).toBe(0);
    expect(open('pages/home').subSketches).toMatchObject([{ target: 'elements/hero' }]);
    expect(open('elements/hero').subSketches).toMatchObject([{ target: 'components/button' }]);

    expect(await cli('ready', 'pages/home')).toBe(1);
    expect(lines.at(-1)).toBe(
      'pages/home waits on its open sub-sketch elements/hero - each merges first, with its own click',
    );
    expect(await cli('ready', 'elements/hero')).toBe(1);
    expect(mergeRefusalOf({ product: product(), sketch: open('elements/hero') })).toBe(
      'elements/hero waits on its open sub-sketch components/button - each merges first, with its own click',
    );

    expect(discardSketch({ target, sketch: open('components/button') })).toBeNull();
    expect(await cli('ready', 'elements/hero')).toBe(1);
    expect(lines.at(-1)).toBe(
      'elements/hero waits on its sub-sketch components/button, which was discarded - open it again: sketch new components/button --for elements/hero',
    );

    expect(await cli(...button, '--for', 'elements/hero')).toBe(0);
    expect(mergeAlone('components/button')).toEqual(['components/button']);
    expect(subSketchProblemOf(open('elements/hero'))).toBeNull();
    expect(subSketchProblemOf(open('pages/home'))).toBe(
      'pages/home waits on its open sub-sketch elements/hero - each merges first, with its own click',
    );
    expect(mergeAlone('elements/hero')).toEqual(['elements/hero']);
    expect(subSketchProblemOf(open('pages/home'))).toBeNull();
  }, 240_000);
});

const TAG_IN_HOME = `import { definePart, drawing, html } from '@design-system';

export default definePart<{ label: string }>({
  note: 'Pill with the accent of home direction a.',
  states: { default: { label: 'Neu' } },
  describe: { default: 'The tag; check that it reads as a label.' },
  render: ({ label }) => drawing({ body: html\`<span class="acme-tag">\${label}</span>\`, styles: '' }),
});
`;

describe('the seed of a sub-sketch', () => {
  afterEach(() => vi.restoreAllMocks());

  // Lifecycle rule 8: each sub-sketch starts with the look of the parent's chosen direction; the user picks "So ausarbeiten" or "Erst 3 Richtungen".
  it("seeds each child from the chosen parent variant and starts either one worked version or three distinct directions on the child's own choice", async () => {
    const target = subSketchAcme();
    const lines: string[] = [];
    const productDir = join(target, DESIGN_DIR, 'acme');
    const product = () =>
      resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
    const open = (key: string) =>
      findSketch({ productDir, product: 'acme', sketch: parseTarget(key) as SketchTarget }) as Sketch;
    const cli = (...argv: string[]) =>
      designSketch({
        target,
        argv: [...argv, '--product', 'acme', '--by', 'claude-opus-5-5'],
        invocation: 'et design',
      });
    const designer = originOf('designer');
    const productOnly = ['--product-only', '--reason', 'the tag of acme alone'];

    vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)));
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => void lines.push(String(line)));

    expect(await cli('new', 'pages/home', '--variants', 'a,b')).toBe(0);
    write(resolve(variantDirOf(open('pages/home'), 'b'), 'components/tag/tag.ts'), TAG_IN_HOME.replace('a.', 'b.'));
    write(resolve(variantDirOf(open('pages/home'), 'a'), 'components/tag/tag.ts'), TAG_IN_HOME);
    markSketchReady({ checkout: target, sketch: open('pages/home') });
    chooseDirection({ sketch: open('pages/home'), variant: 'a', origin: designer });

    expect(await cli('new', 'components/chip', ...productOnly, '--for', 'pages/home')).toBe(1);
    expect(lines.at(-1)).toBe(
      'pages/home direction a draws no components/chip in components/chip/ of its variant folder - draw it there first: the sub-sketch starts with that look',
    );
    expect(await cli('new', 'components/tag', ...productOnly, '--variants', 'a,b,c', '--for', 'pages/home')).toBe(1);

    expect(await cli('new', 'components/tag', ...productOnly, '--for', 'pages/home')).toBe(0);
    expect(await cli('new', 'components/button', '--override', '--reason', 'own look', '--for', 'pages/home')).toBe(0);

    const tag = open('components/tag');
    const awaiting =
      'components/tag starts with the look of pages/home direction a and waits for the user\'s choice in Studio: "So ausarbeiten" (work this one variant out) or "Erst 3 Richtungen" (draw 3 clearly different directions first) - draw nothing until then';

    expect(tag.variants).toEqual(['a']);
    expect(tag.seed).toMatchObject({ parent: 'pages/home', variant: 'a' });
    expect(tag.seed?.choice).toBeUndefined();
    expect(readFileSync(resolve(variantDirOf(tag, 'a'), 'components/tag/tag.ts'), 'utf8')).toContain(
      'Pill with the accent of home direction a.',
    );
    expect(lines).toContain(awaiting);
    expect(await cli('ready', 'components/tag')).toBe(1);
    expect(lines.at(-1)).toBe(awaiting);
    expect(await cli('variant', 'components/tag', 'b', '--from', 'a')).toBe(1);
    expect(lines.at(-1)).toBe(awaiting);

    const worked = chooseSeed({ sketch: open('components/tag'), choice: 'work', origin: designer }) as Sketch;

    expect(open('components/tag')).toMatchObject({ seed: { choice: 'work' }, direction: { variant: 'a' } });
    expect(seedChoiceProblemOf(worked)).toBeNull();
    expect(newPartAlternativesProblemOf({ product: product(), sketch: open('components/tag') })).toBeNull();
    expect(mergeVariantOf(open('components/tag'))).toBe('a');
    expect(chooseSeed({ sketch: worked, choice: 'explore', origin: designer })).toBe(
      'components/tag already chose "So ausarbeiten"',
    );

    chooseSeed({ sketch: open('components/button'), choice: 'explore', origin: designer });

    expect(open('components/button').direction).toBeUndefined();
    expect(newPartAlternativesProblemOf({ product: product(), sketch: open('components/button') })).toBe(
      'components/button holds 1 live (a): the user asked for 3 clearly different directions first ("Erst 3 Richtungen") - add the rest with sketch variant',
    );
    expect(await cli('variant', 'components/button', 'b,c', '--from', 'a')).toBe(0);
    expect(open('components/button').variants).toEqual(['a', 'b', 'c']);
    expect(newPartAlternativesProblemOf({ product: product(), sketch: open('components/button') })).toBeNull();
    expect(mergeVariantOf(open('components/button'))).toBeNull();
  }, 240_000);
});
