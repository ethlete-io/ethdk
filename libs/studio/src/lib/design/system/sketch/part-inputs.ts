import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { ResolvedProduct } from '../resolve-product';
import { importedPartsOf } from './drawn-parts';
import { switchesOf } from './part-definition';
import { listSketches, liveVariantsOf, Sketch, variantDirOf } from './sketch';

/**
 * The names and text values of the switches the parts `variant` draws declare, lower-cased: the product's part files
 * and the part files of the open sketches of the product and its base. These are inputs of the part, not words of
 * the product's language.
 */
export const drawnPartInputsOf = (options: { product: ResolvedProduct; sketch: Sketch; variant: string }) => {
  const { product, sketch, variant } = options;
  const inputs = new Set<string>();
  const keys = importedPartsOf(sketch, variant);

  if (keys.size === 0) return inputs;

  const sources = product.parts.filter((part) => keys.has(`${part.layer}/${part.name}`)).map((part) => part.source);

  for (const source of [product, product.base]) {
    if (!source) continue;

    for (const open of listSketches({ productDir: source.dir, product: source.name })) {
      if (typeof open === 'string') continue;

      for (const key of keys) {
        const [layer, name] = key.split('/');

        for (const each of liveVariantsOf(open)) {
          const file = resolve(variantDirOf(open, each), `${layer}/${name}/${name}.ts`);

          if (existsSync(file)) sources.push(readFileSync(file, 'utf8'));
        }
      }
    }
  }

  for (const source of sources)
    for (const [name, values] of Object.entries(switchesOf(source) ?? {})) {
      inputs.add(name.toLowerCase());
      values.forEach((value) => typeof value === 'string' && inputs.add(value.toLowerCase()));
    }

  return inputs;
};
