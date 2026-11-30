import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from '../design-config';
import { loadingOn } from '../warm-draw';
import { inputInitialsOf } from './dropped-props';
import { productModuleIdOf } from './system-modules';
import { angularCompilerOf, componentTemplateOf, missingStateOf } from './undesigned-branches';

describe('missingStateOf on the committed Studio parts', () => {
  it('uses the authored crop-toggle inputs for the Studio variant-cell screen branch (B1064)', async () => {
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

    expect(
      missingStateOf({
        compiler,
        template: componentTemplateOf(component) ?? '',
        inputs: inputInitialsOf(readFileSync(component, 'utf8')),
        states,
        branch: '@if (screen())',
      }),
    ).toEqual({ state: 'screen', props: expect.objectContaining({ state: 'hover', screen: 'crop', shown: 60 }) });
  }, 120_000);
});
