const DESIGN_ROOT = '/.ethlete/design/';
const PART_ENTRY = /^[^/]+\/((?:foundations|components|elements|pages)\/[^/]+)\/direction\.component\.ts$/u;

export type ResourceResult = { name: string; responseStatus?: number };

/** The `@design/...` import a design module URL stands for, or its path under the design root; null outside it. */
export const designModuleOf = (url: string) => {
  const path = new URL(url, 'http://studio').pathname;
  const at = path.indexOf(DESIGN_ROOT);

  if (at < 0) return null;

  const inner = decodeURIComponent(path.slice(at + DESIGN_ROOT.length));
  const part = PART_ENTRY.exec(inner)?.[1];

  return part ? `@design/${part}` : inner;
};

/** Design modules that answered 404, minus those a later request loaded. */
export const missingModulesAfter = (missing: ReadonlySet<string>, results: readonly ResourceResult[]) => {
  const next = new Set(missing);

  for (const { name, responseStatus } of results) {
    const module = designModuleOf(name);

    if (!module || !responseStatus) continue;
    if (responseStatus === 404) next.add(module);
    else if (responseStatus < 400) next.delete(module);
  }

  return next;
};

export const missingModuleNoteOf = (modules: readonly string[]) =>
  modules.length ? `Lädt nicht, ${modules.length > 1 ? 'fehlen' : 'fehlt'}: ${modules.join(', ')}` : null;
