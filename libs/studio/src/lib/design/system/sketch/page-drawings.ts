import { DesignConfig } from '../../design-config';
import { loadingOn, WarmDraw } from '../../warm-draw';
import { Problem } from '../problem';
import { partFilesOf } from '../product';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { productModuleIdOf, SketchVariant } from '../system-modules';
import { EDIT_OLD } from './edit-old-base';
import { isEditSketch } from './merged-parts';
import { Sketch, variantDirOf } from './sketch';

// Vite loads atRest separately, and the same registry key exposes drawings the first round hides until merge.
const ALL_STATES = Symbol.for('ethlete.studio.atRest.states');

type PageModule = { default?: { states?: Record<string, unknown>; [ALL_STATES]?: string[] } };

export const pageDrawingProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  warm?: WarmDraw;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
}): Promise<Problem[]> => {
  const { product, sketch, variant } = options;
  const directEdit = isEditSketch(sketch) && sketch.variants.includes(EDIT_OLD);

  if (directEdit && variant === EDIT_OLD) return [];

  const pages = partFilesOf(variantDirOf(sketch, variant)).parts.filter((part) => part.layer === 'pages');

  if (pages.length === 0) return [];

  const before = directEdit ? partFilesOf(variantDirOf(sketch, EDIT_OLD)).parts : product.parts;
  const oldDrawing = directEdit ? { target: sketch.target, variant: EDIT_OLD } : null;

  return loadingOn(options, async (server) => {
    const drawingsOf = async (file: string, drawing: SketchVariant | null) => {
      const loaded = (await server.ssrLoadModule(
        productModuleIdOf({ file, product: product.name, sketch: drawing }),
      )) as PageModule;
      const part = loaded.default;

      if (!part?.states || typeof part.states !== 'object') throw new Error('the page exports no states');

      return part[ALL_STATES] ?? Object.keys(part.states);
    };

    const byPage = await Promise.all(
      pages.map(async (page): Promise<Problem[]> => {
        const key = partKeyOf(page);
        const previous = before.find((part) => partKeyOf(part) === key);
        const problem = { rule: 'STATES', file: page.file, part: key };

        try {
          const drawings = await drawingsOf(page.file, { target: sketch.target, variant });

          if (drawings.length <= 1) return [];

          const existing = previous ? await drawingsOf(previous.file, oldDrawing) : [];
          const added = existing.length ? drawings.filter((name) => !existing.includes(name)) : drawings.slice(1);

          if (added.length === 0) return [];

          return [
            {
              ...problem,
              states: added,
              message: `${key} already has a drawing and cannot add ${added.join(', ')} - add a page switch value or add the case to the sub-part it changes`,
            },
          ];
        } catch (error) {
          return [
            {
              ...problem,
              message: `cannot verify the drawings of ${key}: ${error instanceof Error ? error.message : String(error)}`,
            },
          ];
        }
      }),
    );

    return byPage.flat();
  });
};
