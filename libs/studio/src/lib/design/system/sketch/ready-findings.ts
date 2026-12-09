import { PictureOf } from '../../merge-compare';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { Sketch } from './sketch';
import { SketchPartLoader, unchangedStatesOf } from './unchanged-states';

export type ReadyFindingScope = { part: string; variants: readonly string[]; states: readonly string[] };

export type ReadyFinding = { line: string; scope?: ReadyFindingScope };

export type ReadyFindingLines = { refusals: string[]; warnings: string[] };

const mergedTargetsOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) =>
  sketch.targets.filter((target) => product.parts.some((part) => partKeyOf(part) === target));

type FindingComparison = {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf?: PictureOf;
};

export const partitionReadyFindings = async <TFinding extends { scope?: ReadyFindingScope }>(
  options: FindingComparison & { findings: readonly TFinding[] },
): Promise<{ refusals: TFinding[]; warnings: TFinding[] }> => {
  const { product, sketch, load, pictureOf, findings } = options;

  if (!findings.some(({ scope }) => scope)) return { refusals: [...findings], warnings: [] };

  const merged = new Set(mergedTargetsOf({ product, sketch }));
  const compared = new Map<string, Promise<Set<string>>>();
  const unchangedOf = ({ part, states }: ReadyFindingScope, variant: string) => {
    const names = pictureOf ? [...new Set(states)].sort() : undefined;
    const key = JSON.stringify([part, variant, names]);
    let unchanged = compared.get(key);

    if (!unchanged) {
      unchanged = unchangedStatesOf({ product, sketch, load, part, variant, pictureOf, states: names }).then(
        (same) => new Set(same),
        () => new Set<string>(),
      );
      compared.set(key, unchanged);
    }

    return unchanged;
  };
  const refusals: TFinding[] = [];
  const warnings: TFinding[] = [];

  for (const finding of findings) {
    const scope = finding.scope;
    const warn =
      scope &&
      scope.variants.length > 0 &&
      scope.states.length > 0 &&
      merged.has(scope.part) &&
      (await Promise.all(scope.variants.map((variant) => unchangedOf(scope, variant)))).every((unchanged) =>
        scope.states.every((state) => unchanged.has(state)),
      );

    (warn ? warnings : refusals).push(finding);
  }

  return { refusals, warnings };
};

export const readyWarningLineOf = (sketch: Sketch, line: string) =>
  `WARNING ${line} (merged, ${sketch.target} leaves these states unchanged)`;

export const readyFindingLinesOf = async (
  options: FindingComparison & { findings: readonly ReadyFinding[] },
): Promise<ReadyFindingLines> => {
  const { refusals, warnings } = await partitionReadyFindings(options);

  return {
    refusals: refusals.map(({ line }) => line),
    warnings: warnings.map(({ line }) => readyWarningLineOf(options.sketch, line)),
  };
};
