import { INTERACTION_REPEAT_RULE } from '../build-ready-contract';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { interactionRepeatMessageOf, RepeatedInteractions, repeatedInteractionsOf } from '../rules/interaction-repeat';
import { overlaySketch } from './overlay';
import { ReadyFinding } from './ready-findings';
import { rejectionOf, Sketch } from './sketch';
import { SketchPartLoader } from './unchanged-states';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const comparedStatesOf = (definition: unknown, { row, baseRow, interactions }: RepeatedInteractions) => {
  const rows = isRecord(definition) && isRecord(definition['grid']) ? definition['grid']['rows'] : null;
  const cellsOf = (name: string) => (isRecord(rows) && isRecord(rows[name]) ? rows[name] : {});

  return [row, baseRow].flatMap((name) =>
    ['rest', ...interactions].map((column) => cellsOf(name)[column]).filter((state) => typeof state === 'string'),
  );
};

export const interactionRepeatFindingsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<ReadyFinding[]> => {
  const { product, sketch, load } = options;
  const findings: ReadyFinding[] = [];

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const part = parts.find((entry) => partKeyOf(entry) === target);

      if (!part || part.origin === 'base') continue;

      const loaded = (await load({
        file: part.file,
        product: product.name,
        sketch: { target: sketch.target, variant },
      }).catch(() => null)) as { default?: unknown } | null;

      for (const repeated of await repeatedInteractionsOf(loaded?.default))
        findings.push({
          line: `${INTERACTION_REPEAT_RULE} ${sketch.target} ${variant} ${target}: ${interactionRepeatMessageOf(repeated)}`,
          scope: { part: target, variants: [variant], states: comparedStatesOf(loaded?.default, repeated) },
        });
    }
  }

  return findings;
};
