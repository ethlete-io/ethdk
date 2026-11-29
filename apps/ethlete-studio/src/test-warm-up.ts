type ComponentDef = {
  directiveDefs?: DefList | null;
  pipeDefs?: DefList | null;
};

type DefList = (() => readonly { type: unknown }[]) | readonly { type: unknown }[];

type EvaluatedModules = {
  idToModuleMap: Map<string, { exports?: Record<string, unknown>; imports?: Set<string> }>;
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

const APP_SOURCE = decodeURIComponent(import.meta.url.slice(0, import.meta.url.lastIndexOf('/') + 1))
  .replace(/^file:\/\//, '')
  .replace(/^\/(?=[A-Za-z]:)/, '');

/**
 * The exports of every module the spec file `filepath` imports directly, and of every module under `appSource` it
 * reaches through modules under `appSource`, so a component an app module opens from code is included.
 */
export const specImportExportsOf = (
  filepath: string,
  { modules = evaluatedModulesOf(), appSource = APP_SOURCE }: { modules?: EvaluatedModules; appSource?: string } = {},
) => {
  const reached = new Set<string>();
  const queue = [...(modules.fileToModulesMap.get(filepath) ?? [])].flatMap((spec) => [...spec.imports]);
  const direct = new Set(queue);

  while (queue.length > 0) {
    const id = queue.pop() as string;

    if (reached.has(id)) continue;

    reached.add(id);

    if (id.startsWith(appSource)) queue.push(...(modules.idToModuleMap.get(id)?.imports ?? []));
  }

  return [...reached]
    .filter((id) => direct.has(id) || id.startsWith(appSource))
    .flatMap((id) => Object.values(modules.idToModuleMap.get(id)?.exports ?? {}));
};

/** Compiles every Angular class the spec file `filepath` reaches, with the component trees they render. */
export const warmSpecImports = (filepath: string) => warmAngularClasses(specImportExportsOf(filepath));

/** Whether `warmed` holds a component, so the spec renders one. */
export const rendersComponents = (warmed: Iterable<unknown>) =>
  [...warmed].some((value) => typeof value === 'function' && Object.hasOwn(value, 'ɵcmp'));
