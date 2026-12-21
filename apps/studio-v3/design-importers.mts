type GraphModule = { file?: string | null; importers: Iterable<GraphModule> };

/** The design sources that import any of the given modules, directly or through another module. */
export const designImportersOf = (modules: Iterable<GraphModule>, isDesignSource: (file: string) => boolean) => {
  const files = new Set<string>();
  const seen = new Set<GraphModule>();
  const visit = (module: GraphModule) => {
    for (const importer of module.importers) {
      if (seen.has(importer)) continue;
      seen.add(importer);
      if (importer.file && isDesignSource(importer.file)) files.add(importer.file);
      visit(importer);
    }
  };
  for (const module of modules) visit(module);

  return files;
};
