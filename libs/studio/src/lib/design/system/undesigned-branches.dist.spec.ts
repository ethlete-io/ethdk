import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../design-config';
import { loadingOn } from '../warm-draw';
import { inputInitialsOf } from './dropped-props';
import { productModuleIdOf } from './system-modules';
import { angularCompilerOf, componentTemplateOf, missingStateOf } from './undesigned-branches';

describe('missingStateOf on the committed Studio parts', () => {
  const variantCellOf = async () => {
    const compiler = await angularCompilerOf();

    if (!compiler) throw new Error('@angular/compiler is not installed');

    const target = resolve(__dirname, '../../../../../..');
    const config = readConfig(target) ?? {};
    const file = join(target, '.ethlete/design/studio/elements/variant-cell/variant-cell.ts');
    const component = join(target, 'apps/ethlete-studio/src/app/design-parts/variant-cell/variant-cell.component.ts');
    const states = await loadingOn({ target, config }, async (server) => {
      const loaded = (await server.ssrLoadModule(productModuleIdOf({ file, product: 'studio' }))) as {
        default: { states: Record<string, unknown> };
      };

      return loaded.default.states;
    });

    return {
      compiler,
      template: componentTemplateOf(component) ?? '',
      inputs: inputInitialsOf(readFileSync(component, 'utf8')),
      states,
      branch: '@if (screen())',
    };
  };

  it('uses the authored crop-toggle inputs when the app has no variant-cell (B1064)', async () => {
    expect(missingStateOf(await variantCellOf())).toEqual({
      state: 'screen',
      props: expect.objectContaining({ state: 'hover', screen: 'crop', shown: 60 }),
    });
  }, 120_000);

  it('drives the Studio variant-cell screen branch with the live winter cell inputs (B1064)', async () => {
    const liveProps = {
      state: 'winter',
      variant: 'built',
      frameKey: 'built winter',
      width: 512,
      height: 512,
      shown: 512,
      screen: null,
    };

    expect(missingStateOf({ ...(await variantCellOf()), liveProps })).toEqual({
      state: 'screen',
      props: { ...liveProps, screen: 'crop' },
    });
  }, 120_000);

  it('keeps the built System sketch crop when VariantCell has no authored screen state (B1064)', async () => {
    const variantCell = await variantCellOf();
    const states = Object.fromEntries(
      Object.entries(variantCell.states).filter(([, props]) => !(props as { screen?: unknown }).screen),
    );
    const liveProps = {
      state: 'part',
      variant: 'a',
      frameKey: 'a part',
      width: 1440,
      height: 900,
      shown: 1260,
      crop: 'scale(2.4) translate(-519px, -337px)',
      screen: 'crop',
    };

    expect(missingStateOf({ ...variantCell, states, liveProps })).toEqual({ state: 'screen', props: liveProps });
  }, 120_000);
});
