import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { createTestDesignServer } from '../../design-server.fixtures';
import { designSketch } from '../../sketch-command';
import { productModuleIdOf } from '../system-modules';
import { removedAtRestLineOf, withAtRest } from './override-round-one';
import { Sketch } from './sketch';

const REPO = resolve(__dirname, '../../../../../../..');
const SDK_BUTTON = join(REPO, '.ethlete/design/sdk/components/button');
const SDK_DESIGN = join(REPO, 'libs/components/design');
const INSTALLED = 'node_modules/@ethlete/components';
const CORE = 'node_modules/@ethlete/core';

const writeJson = (file: string, value: unknown) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(value), 'utf8');
};

const tomflixOnTheSdk = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-override-round-one-'));
  const design = join(target, INSTALLED, 'design');

  writeJson(join(target, INSTALLED, 'package.json'), {
    name: '@ethlete/components',
    exports: { './design/*': './design/*.ts' },
  });
  cpSync(SDK_BUTTON, join(design, 'sdk/components/button'), { recursive: true });
  writeJson(join(design, 'config.json'), { products: { sdk: { presets: { desktop: { width: 1440 } } } } });

  symlinkSync(join(REPO, 'libs/components/src'), join(target, INSTALLED, 'src'));
  writeJson(join(target, CORE, 'package.json'), { name: '@ethlete/core', exports: { './design/*': './design/*.ts' } });
  symlinkSync(join(REPO, 'libs/core/design'), join(target, CORE, 'design'));
  symlinkSync(join(REPO, 'libs/core/src'), join(target, CORE, 'src'));

  for (const file of readdirSync(SDK_DESIGN).filter((name) => name.endsWith('.ts') && !name.endsWith('.spec.ts')))
    symlinkSync(join(SDK_DESIGN, file), join(design, file));

  writeJson(join(target, DESIGN_DIR, 'config.json'), {
    products: { tomflix: { styles: [], base: '@ethlete/components', schemes: ['dark'] } },
  });
  mkdirSync(join(target, DESIGN_DIR, 'tomflix'), { recursive: true });

  return target;
};

const run = (target: string, ...argv: string[]) => designSketch({ target, argv, invocation: 'et design' });

const drawnStatesOf = async (target: string, variants: string[]) => {
  const server = await createTestDesignServer({ target, config: readConfig(target) ?? {}, listen: false });

  try {
    const states = await Promise.all(
      variants.map(async (variant) => {
        const file = join(
          target,
          DESIGN_DIR,
          'tomflix/sketches/components-button',
          variant,
          'components/button/button.ts',
        );
        const loaded = await server.ssrLoadModule(
          productModuleIdOf({ file, product: 'tomflix', sketch: { target: 'components/button', variant } }),
        );

        return Object.keys((loaded['default'] as { states: object }).states).map((state) => `${variant} ${state}`);
      }),
    );

    return states.flat();
  } finally {
    await server.close();
  }
};

describe('round 1 of an override sketch', () => {
  it('draws each variant of the SDK button at rest, not its 65 states (client run 2026-11-29-1248)', async () => {
    const target = tomflixOnTheSdk();

    expect(
      await run(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a,b,c',
        '--by',
        'claude-opus-5-5',
      ),
    ).toBe(0);
    expect(await drawnStatesOf(target, ['a', 'b', 'c'])).toEqual(['a filled', 'b filled', 'c filled']);
  }, 60_000);

  it('adds the --asks states, and a later round from the pick draws every state again', async () => {
    const target = tomflixOnTheSdk();
    const by = ['--by', 'claude-opus-5-5'];

    expect(
      await run(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a,b',
        '--asks',
        'filled-hover',
        ...by,
      ),
    ).toBe(0);
    expect(await drawnStatesOf(target, ['a', 'b'])).toEqual([
      'a filled',
      'a filled-hover',
      'b filled',
      'b filled-hover',
    ]);
    expect(
      await run(target, 'variant', 'components/button', 'c', '--from', 'a', '--round', 'r2', '--note', 'a won', ...by),
    ).toBe(0);
    expect(await drawnStatesOf(target, ['c'])).toHaveLength(65);
  }, 60_000);

  it('draws the states a later `sketch round --asks` names (colour sketch of client run 2026-11-29-1711)', async () => {
    const target = tomflixOnTheSdk();
    const by = ['--by', 'claude-opus-5-5'];

    expect(
      await run(target, 'new', 'components/button', '--override', '--reason', 'own look', '--variants', 'a,b', ...by),
    ).toBe(0);
    expect(await run(target, 'round', 'components/button', 'r1', '--asks', 'filled-hover,outline', ...by)).toBe(0);
    expect(await drawnStatesOf(target, ['a', 'b'])).toEqual([
      'a filled',
      'a filled-hover',
      'a outline',
      'b filled',
      'b filled-hover',
      'b outline',
    ]);
  }, 60_000);

  it('refuses before drawing when rest and --asks of every variant pass the frame budget', async () => {
    const target = tomflixOnTheSdk();
    const asks =
      'filled-hover,filled-active,filled-focus-visible,outline,outline-hover,outline-active,outline-focus-visible,tonal';

    expect(
      await run(
        target,
        'new',
        'components/button',
        '--override',
        '--reason',
        'own look',
        '--variants',
        'a,b,c',
        '--asks',
        asks,
        '--by',
        'x',
      ),
    ).toBe(1);
    expect(existsSync(join(target, DESIGN_DIR, 'tomflix/sketches/components-button'))).toBe(false);
  });
});

describe('removedAtRestLineOf on the colour sketch of client run 2026-11-29-1711', () => {
  const colors = "import { definePart, html } from '@design-system';\n\nexport default definePart({ states: {} });\n";
  const colourSketch = (files: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-removed-at-rest-'));

    for (const [variant, source] of Object.entries(files)) {
      mkdirSync(join(dir, variant, 'foundations/colors'), { recursive: true });
      writeFileSync(join(dir, variant, 'foundations/colors/colors.ts'), source, 'utf8');
    }

    return {
      dir,
      target: 'foundations/colors',
      targets: ['foundations/colors'],
      variants: Object.keys(files),
      merge: 'override',
      rounds: [{ key: 'r1', title: 'Grundfarben', note: 'n', asks: ['surface-dark'] }],
    } as unknown as Sketch;
  };

  it('refuses the variants whose files lost the atRest wrap', () => {
    const wrapped = withAtRest(colors, ['surface-dark']) as string;
    const line = removedAtRestLineOf(colourSketch({ a: colors, b: colors, c: wrapped }));

    expect(line).toContain('foundations/colors a, b: the `atRest(...)` wrap of round 1 is gone');
  });

  it('accepts wrapped variants, a one-variant override and a later round', () => {
    const wrapped = withAtRest(colors, ['surface-dark']) as string;

    expect(removedAtRestLineOf(colourSketch({ a: wrapped, b: wrapped }))).toBeNull();
    expect(removedAtRestLineOf(colourSketch({ a: colors }))).toBeNull();

    const later = colourSketch({ a: colors, b: colors });

    later.rounds.push({ key: 'r2', title: 'x', note: 'n' } as never);
    expect(removedAtRestLineOf(later)).toBeNull();
  });
});
