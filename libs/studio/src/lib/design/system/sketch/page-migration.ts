import { readFileSync } from 'fs';
import { DesignConfig } from '../../design-config';
import { loadingOn, WarmDraw } from '../../warm-draw';
import { Problem } from '../problem';
import { partFilesOf } from '../product';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { productModuleIdOf } from '../system-modules';
import { EDIT_OLD } from './edit-old-base';
import { isEditSketch } from './merged-parts';
import { stateNamesOf } from './part-definition';
import { listSketches, parseTarget, Sketch, SketchMigrationEntry, variantDirOf } from './sketch';

const ALL_STATES = Symbol.for('ethlete.studio.atRest.states');

type PageModule = {
  default?: { states?: Record<string, unknown>; switches?: Record<string, unknown[]>; [ALL_STATES]?: string[] };
};

export const MIGRATE_USAGE = 'sub-part <layer>/<name> | switch <name>=<value> | checker';

export const migrationOf = async (options: {
  target: string;
  config: DesignConfig;
  warm?: WarmDraw;
  product: ResolvedProduct;
  targets: string[];
}): Promise<SketchMigrationEntry[]> => {
  const { product, targets } = options;
  const pages = product.parts.filter((part) => part.layer === 'pages' && targets.includes(partKeyOf(part)));
  const unread = pages.filter((page) => stateNamesOf(readFileSync(page.file, 'utf8')) === null);
  const loaded = new Map<string, string[]>();

  if (unread.length > 0)
    await loadingOn(options, async (server) => {
      for (const page of unread) {
        const module = (await server.ssrLoadModule(
          productModuleIdOf({ file: page.file, product: product.name, sketch: null }),
        )) as PageModule;
        const part = module.default;

        loaded.set(page.file, part?.[ALL_STATES] ?? Object.keys(part?.states ?? {}));
      }
    });

  return pages.flatMap((page) => {
    const drawings = stateNamesOf(readFileSync(page.file, 'utf8')) ?? loaded.get(page.file) ?? [];

    return drawings.length > 1 ? drawings.map((drawing) => ({ page: partKeyOf(page), drawing })) : [];
  });
};

const targetTextOf = (entry: SketchMigrationEntry) => {
  const { to } = entry;

  if (!to) return 'unsorted';
  if (to.kind === 'sub-part') return `sub-part ${to.part}`;
  if (to.kind === 'switch') return `switch ${to.name}=${to.value}`;

  return 'checker';
};

export const migrationLinesOf = (sketch: Pick<Sketch, 'target' | 'product' | 'migration'>) => {
  const migration = sketch.migration ?? [];

  if (migration.length === 0) return [];

  const width = Math.max(...migration.map((entry) => entry.drawing.length));

  return [
    ...[...new Set(migration.map((entry) => entry.page))].flatMap((page) => {
      const entries = migration.filter((entry) => entry.page === page);

      return [
        `${page} has ${entries.length} drawings; a page keeps one. Sort each before ready (a sub-part merges first):`,
        ...entries.map((entry) => `  ${entry.drawing.padEnd(width)}  ${targetTextOf(entry)}`),
      ];
    }),
    `  sketch migrate ${sketch.target} <drawing> ${MIGRATE_USAGE} --by <model id> --product ${sketch.product}`,
  ];
};

export const sortedMigrationOf = (options: {
  sketch: Pick<Sketch, 'target' | 'migration'>;
  drawing: string;
  words: string[];
}): SketchMigrationEntry[] | string => {
  const { sketch, drawing, words } = options;
  const migration = sketch.migration ?? [];

  if (migration.length === 0) return `${sketch.target} lists no drawings to migrate`;

  const [page, name] = drawing.includes(':') ? drawing.split(':') : [undefined, drawing];
  const matches = migration.filter((entry) => entry.drawing === name && (page === undefined || entry.page === page));

  if (matches.length === 0)
    return `${sketch.target} lists no drawing "${drawing}" - it lists ${migration.map((entry) => entry.drawing).join(', ')}`;
  if (matches.length > 1) return `"${drawing}" is a drawing of more than one page: name it as <layer>/<name>:${name}`;

  const [kind, value, ...rest] = words;
  const to = (): SketchMigrationEntry['to'] | string => {
    if (kind === 'checker' && value === undefined) return { kind: 'checker' };
    if (kind === 'sub-part' && value !== undefined && rest.length === 0) {
      const part = parseTarget(value);

      return typeof part === 'string' ? part : { kind: 'sub-part', part: partKeyOf(part) };
    }

    const [switchName, ...switchValue] = (value ?? '').split('=');

    if (kind === 'switch' && rest.length === 0 && switchName && switchValue.length > 0)
      return { kind: 'switch', name: switchName, value: switchValue.join('=') };

    return `sort a drawing as ${MIGRATE_USAGE}`;
  };
  const sorted = to();

  if (typeof sorted === 'string') return sorted;

  return migration.map((entry) => (matches.includes(entry) ? { ...entry, to: sorted } : entry));
};

const isOpenIn = (options: { dir: string; name: string; part: string }) =>
  listSketches({ productDir: options.dir, product: options.name }).some(
    (sketch) => typeof sketch !== 'string' && sketch.targets.includes(options.part),
  );

export const migrationRefusalLinesOf = (options: { product: ResolvedProduct; sketch: Sketch }) => {
  const { product, sketch } = options;

  return (sketch.migration ?? []).flatMap(({ page, drawing, to }) => {
    if (!to) return [`PAGE-MIGRATION ${page}: drawing ${drawing} is unsorted - sort it as ${MIGRATE_USAGE}`];
    if (to.kind !== 'sub-part') return [];

    const open = [product, ...(product.base ? [product.base] : [])].some((source) =>
      isOpenIn({ dir: source.dir, name: source.name, part: to.part }),
    );
    const merged = product.parts.some((part) => partKeyOf(part) === to.part);

    if (open)
      return [
        `PAGE-MIGRATION ${page}: drawing ${drawing} goes to ${to.part}, which is still an open sketch - merge it first`,
      ];
    if (!merged)
      return [
        `PAGE-MIGRATION ${page}: drawing ${drawing} goes to ${to.part}, which the product does not hold - open and merge it first`,
      ];

    return [];
  });
};

export const migrationSwitchProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  warm?: WarmDraw;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
}): Promise<Problem[]> => {
  const { product, sketch, variant } = options;
  const switches = (sketch.migration ?? []).filter((entry) => entry.to?.kind === 'switch');

  if (switches.length === 0 || (isEditSketch(sketch) && variant === EDIT_OLD)) return [];

  const pages = partFilesOf(variantDirOf(sketch, variant)).parts.filter((part) => part.layer === 'pages');

  return loadingOn(options, async (server) => {
    const problems: Problem[] = [];

    for (const { page, drawing, to } of switches) {
      if (to?.kind !== 'switch') continue;

      const file = pages.find((part) => partKeyOf(part) === page)?.file;
      const problem = { rule: 'STATES', file: file ?? variantDirOf(sketch, variant), part: page };

      if (!file) {
        problems.push({
          ...problem,
          message: `drawing ${drawing} goes to a switch of ${page}, which this variant does not draw`,
        });
        continue;
      }

      const values = await server
        .ssrLoadModule(productModuleIdOf({ file, product: product.name, sketch: { target: sketch.target, variant } }))
        .then(
          (module) => (module as PageModule).default?.switches?.[to.name],
          (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
        );

      if (values instanceof Error) {
        problems.push({ ...problem, message: `cannot read the switches of ${page}: ${values.message}` });
        continue;
      }

      if (!values)
        problems.push({
          ...problem,
          message: `drawing ${drawing} goes to switch ${to.name}, which ${page} does not declare in switches`,
        });
      else if (!values.some((value) => String(value) === to.value))
        problems.push({
          ...problem,
          message: `drawing ${drawing} goes to ${to.name}=${to.value}, but ${page} lists only ${values.map(String).join(', ')} for ${to.name}`,
        });
    }

    return problems;
  });
};
