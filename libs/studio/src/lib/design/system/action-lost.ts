import { resolve } from 'path';
import { DesignConfig } from '../design-config';
import { ACTION_LOST_RULE } from './build-ready-contract';
import { READY_FILE, readRecordedActions } from './part-ready';
import { Problem } from './problem';
import { partKeyOf, ResolvedPart, ResolvedProduct } from './resolve-product';
import { productModuleIdOf } from './system-modules';
import { declaredActionsOf } from './declared-actions';
import { loadingOn, WarmDraw } from '../warm-draw';

/** Loads the module of a part file as `product` draws it. */
export type PartModuleLoader = (options: { file: string; product: string }) => Promise<unknown>;

export const ACTION_SCAN_FAILED_RULE = 'ACTION-SCAN-FAILED';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const definitionOf = async (options: { load: PartModuleLoader; product: ResolvedProduct; part: ResolvedPart }) => {
  const module = await options.load({ file: options.part.file, product: options.product.name });

  return isRecord(module) ? module['default'] : undefined;
};

export type PartActionsMemo = Map<string, Promise<string[] | string>>;

/** The declared action keys of one part, or why they could not be read. A `memo` shares the result between callers of one run. */
export const partActionsOf = (options: {
  load: PartModuleLoader;
  product: ResolvedProduct;
  part: string;
  memo?: PartActionsMemo;
}): Promise<string[] | string> => {
  const { memo } = options;
  const known = memo?.get(options.part);

  if (known) return known;

  const read = readPartActionsOf(options);

  memo?.set(options.part, read);

  return read;
};

const readPartActionsOf = async (options: {
  load: PartModuleLoader;
  product: ResolvedProduct;
  part: string;
}): Promise<string[] | string> => {
  const resolved = options.product.parts.find((candidate) => partKeyOf(candidate) === options.part);

  if (!resolved) return `product "${options.product.name}" has no part "${options.part}"`;

  try {
    return await declaredActionsOf(await definitionOf({ ...options, part: resolved }));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

export const productActionsOf = async (options: {
  load: PartModuleLoader;
  product: ResolvedProduct;
  memo?: PartActionsMemo;
}) => {
  const keys = new Set<string>();
  const problems: Problem[] = [];

  for (const part of options.product.parts) {
    const key = partKeyOf(part);
    const declared = await partActionsOf({ ...options, part: key });

    if (typeof declared === 'string')
      problems.push({
        rule: ACTION_SCAN_FAILED_RULE,
        file: part.file,
        part: key,
        message: `could not read declared actions of ${key}: ${declared}`,
      });
    else for (const action of declared) keys.add(action);
  }

  return { keys, problems };
};

/** Runs `use` with a loader on a design server of its own, closed afterwards. */
export const withPartLoader = async <T>(
  options: { target: string; config: DesignConfig; warm?: WarmDraw },
  use: (load: PartModuleLoader) => Promise<T>,
) =>
  loadingOn(options, (server) =>
    use(({ file, product }) => server.ssrLoadModule(productModuleIdOf({ file, product }))),
  );

/**
 * An ACTION-LOST problem for every action key a check record in the product's ready.json holds that no part of the
 * product declares now, at the part's file. A record without actions is skipped.
 */
export const actionLostOf = (options: {
  product: ResolvedProduct;
  declared: ReadonlySet<string>;
  invocation: string;
  part?: string;
}): Problem[] => {
  const { product, declared, invocation } = options;

  return Object.entries(readRecordedActions(product.dir))
    .filter(([part]) => !options.part || part === options.part)
    .flatMap(([part, record]) => {
      const file =
        product.parts.find((candidate) => partKeyOf(candidate) === part)?.file ?? resolve(product.dir, READY_FILE);

      return record.actions
        .filter((key) => !declared.has(key))
        .map((key) => ({
          rule: ACTION_LOST_RULE,
          file,
          at: `${part} ${key}`,
          message: `action "${key}" is in the check record of ${part} from ${record.at.slice(0, 10)} and exists nowhere in ${product.name} now - draw it again, or confirm the removal: ${invocation} ready ${part} --product ${product.name} records the actions ${part} declares now, as the merge of a sketch of ${part} does`,
        }));
    });
};

export const actionLostProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  invocation: string;
  part?: string;
  load?: PartModuleLoader;
  warm?: WarmDraw;
  memo?: PartActionsMemo;
}) => {
  const recorded = Object.values(readRecordedActions(options.product.dir)).some((record) => record.actions.length > 0);

  if (!recorded) return [];

  const { keys, problems } = options.load
    ? await productActionsOf({ load: options.load, product: options.product, memo: options.memo })
    : await withPartLoader(options, (load) => productActionsOf({ load, product: options.product, memo: options.memo }));

  return problems.length > 0 ? problems : actionLostOf({ ...options, declared: keys });
};

/** Reads the declared action keys of a part on a design server, or why not; the check record holds them. */
export const declaredPartActionsOf = (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  part: string;
  warm?: WarmDraw;
}) => withPartLoader(options, (load) => partActionsOf({ load, product: options.product, part: options.part }));

export { actionKeysOfMarkup, declaredActionsOf } from './declared-actions';
