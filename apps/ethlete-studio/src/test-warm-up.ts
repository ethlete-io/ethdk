type ComponentDef = {
  directiveDefs?: DefList | null;
  pipeDefs?: DefList | null;
};

type DefList = (() => readonly { type: unknown }[]) | readonly { type: unknown }[];

type EvaluatedModules = {
  idToModuleMap: Map<string, { exports?: Record<string, unknown> }>;
  fileToModulesMap: Map<string, Set<{ imports: Set<string> }>>;
};

const VITEST_WORKER = '__vitest_worker__';

const DEF_KEYS = ['ɵcmp', 'ɵdir', 'ɵpipe', 'ɵmod', 'ɵinj', 'ɵprov', 'ɵfac'] as const;

const defsOf = (list: DefList | null | undefined) => (typeof list === 'function' ? list() : (list ?? []));

/**
 * Compiles the Angular definitions of `values` and of every directive and pipe their components use, so the JIT
 * compile of a component tree is paid once here instead of in the first case that renders it. Returns the warmed
 * classes.
 */
export const warmAngularClasses = (values: Iterable<unknown>, warmed = new Set<unknown>()) => {
  const warm = (value: unknown) => {
    if (typeof value !== 'function' || warmed.has(value)) return;

    warmed.add(value);
    const holder = value as unknown as Record<string, unknown>;

    for (const key of DEF_KEYS) if (Object.hasOwn(value, key)) void holder[key];

    if (!Object.hasOwn(value, 'ɵcmp')) return;

    const def = holder['ɵcmp'] as ComponentDef;

    for (const child of [...defsOf(def.directiveDefs), ...defsOf(def.pipeDefs)]) warm(child.type);
  };

  for (const value of values) warm(value);

  return warmed;
};

const evaluatedModulesOf = (): EvaluatedModules => {
  const worker = (globalThis as unknown as Record<string, { evaluatedModules?: EvaluatedModules } | undefined>)[
    VITEST_WORKER
  ];
  const modules = worker?.evaluatedModules;

  if (!modules?.idToModuleMap || !modules.fileToModulesMap)
    throw new Error('vitest no longer exposes __vitest_worker__.evaluatedModules - adapt warmSpecImports to it');

  return modules;
};

/** The exports of every module the spec file `filepath` imports directly. */
export const specImportExportsOf = (filepath: string, modules = evaluatedModulesOf()) =>
  [...(modules.fileToModulesMap.get(filepath) ?? [])].flatMap((spec) =>
    [...spec.imports].flatMap((id) => Object.values(modules.idToModuleMap.get(id)?.exports ?? {})),
  );

/** Compiles every Angular class the spec file `filepath` imports, with the component trees they render. */
export const warmSpecImports = (filepath: string) => warmAngularClasses(specImportExportsOf(filepath));
