export const OLD_BRACKET_PACKAGE = '@ethlete/bracket';
export const NEW_BRACKET_ENTRY_POINT = '@ethlete/components/bracket';

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;

const OLD_SPECIFIER = /(['"`])@ethlete\/bracket\1/g;

/** Returns the file with every `@ethlete/bracket` module specifier pointed at the new entry point, or `null` when nothing changed. */
export const rewriteBracketImportsInFile = (content: string): string | null => {
  const next = content.replace(OLD_SPECIFIER, (_match, quote: string) => `${quote}${NEW_BRACKET_ENTRY_POINT}${quote}`);

  return next === content ? null : next;
};

export const referencesOldBracketPackage = (content: string) => new RegExp(OLD_SPECIFIER.source).test(content);

/** Returns the manifest without `@ethlete/bracket` in any dependency field, or `null` when it declares none. */
export const removeBracketDependencyFromManifest = (content: string): string | null => {
  const manifest = JSON.parse(content) as Partial<Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>>;
  let changed = false;

  for (const field of DEPENDENCY_FIELDS) {
    const dependencies = manifest[field];

    if (!dependencies || !(OLD_BRACKET_PACKAGE in dependencies)) continue;

    delete dependencies[OLD_BRACKET_PACKAGE];
    changed = true;
  }

  if (!changed) return null;

  const indent = content.match(/^[ \t]+(?=")/m)?.[0] ?? '  ';

  return `${JSON.stringify(manifest, null, indent)}${content.endsWith('\n') ? '\n' : ''}`;
};
