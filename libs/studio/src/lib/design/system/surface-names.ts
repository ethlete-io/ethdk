import ts from 'typescript';

export type NamedSurfaceTheme = { name: string; type: string; elevation: number };

export type SurfaceRename = NamedSurfaceTheme & { to: string };

/** The SDK's name for a surface theme: `<type>` at 0, `<type>-elevated[-<n>]` above, `<type>-sunken[-<n>]` below. */
export const surfaceThemeNameOf = ({ type, elevation }: Omit<NamedSurfaceTheme, 'name'>) => {
  if (elevation === 0) return type;

  const step = Math.abs(elevation);

  return `${type}-${elevation > 0 ? 'elevated' : 'sunken'}${step === 1 ? '' : `-${step}`}`;
};

/**
 * Each surface theme whose name is not the SDK's name for its type and elevation, with that name. Themes that share
 * a type and elevation are left out: one name cannot go to two of them.
 */
export const surfaceRenamesOf = (surfaceThemes: readonly NamedSurfaceTheme[]): SurfaceRename[] =>
  surfaceThemes.flatMap((theme) => {
    const to = surfaceThemeNameOf(theme);
    const shared = surfaceThemes.filter((other) => surfaceThemeNameOf(other) === to).length > 1;

    return theme.name === to || shared || !Number.isInteger(theme.elevation) ? [] : [{ ...theme, to }];
  });

/** One line for a theme whose name is not the SDK's name for its level. */
export const surfaceRenameMessageOf = ({ name, type, elevation, to }: SurfaceRename) =>
  `surface theme ${name} (${type}, elevation ${elevation}) is named ${to} in the SDK scheme (<type> at 0, ` +
  `<type>-elevated, <type>-elevated-<n>, <type>-sunken below 0). Rename it with the sketch tool's surface-names ` +
  'command: one change renames every surface theme and each use of it.';

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const SURFACE_INPUT = String.raw`(?:etProvideSurface|surface|et\w+Surface)`;

const usePatternsOf = (name: string) => {
  const quoted = escaped(name);

  return [
    new RegExp(String.raw`(\b${SURFACE_INPUT}=")${quoted}(")`, 'gu'),
    new RegExp(String.raw`(\[${SURFACE_INPUT}\]="\s*')${quoted}('\s*")`, 'gu'),
    new RegExp(String.raw`(\bet-surface--)${quoted}((?![\w-]))`, 'gu'),
  ];
};

const textOf = (node: ts.Expression | undefined) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;

const numberOf = (node: ts.Expression | undefined): number | undefined => {
  if (!node) return undefined;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const value = numberOf(node.operand);

    return value === undefined ? undefined : -value;
  }

  return undefined;
};

/** The string literal nodes that name a surface theme: `name` of an object literal with a literal type and elevation. */
const surfaceNameNodesOf = (source: ts.SourceFile) => {
  const found: { node: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral; theme: NamedSurfaceTheme }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const valueOf = (key: string) =>
        node.properties.find(
          (property): property is ts.PropertyAssignment =>
            ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === key,
        )?.initializer;
      const nameNode = valueOf('name');
      const name = textOf(nameNode);
      const type = textOf(valueOf('type'));
      const elevation = numberOf(valueOf('elevation'));

      if (
        nameNode &&
        (ts.isStringLiteral(nameNode) || ts.isNoSubstitutionTemplateLiteral(nameNode)) &&
        name !== undefined &&
        type !== undefined &&
        elevation !== undefined
      )
        found.push({ node: nameNode, theme: { name, type, elevation } });
    }
    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

/** The surface themes a source declares as object literals with a literal name, type and elevation. */
export const literalSurfaceThemesOf = (text: string): NamedSurfaceTheme[] =>
  surfaceNameNodesOf(ts.createSourceFile('themes.ts', text, ts.ScriptTarget.Latest, true)).map(({ theme }) => theme);

/**
 * `text` with each renamed surface theme's literal name and each use of it (`etProvideSurface="…"`, a bound string
 * literal, a `surface` input, an overlay `et…Surface` input, an `et-surface--…` class) under its new name. All names
 * change at once, so a swap of two names holds.
 */
export const withSurfaceNames = (text: string, renames: readonly Pick<SurfaceRename, 'name' | 'to'>[]) => {
  const toOf = new Map(renames.map(({ name, to }) => [name, to]));
  const source = ts.createSourceFile('part.ts', text, ts.ScriptTarget.Latest, true);
  const edits = surfaceNameNodesOf(source).flatMap(({ node, theme }) => {
    const to = toOf.get(theme.name);

    return to === undefined ? [] : [{ start: node.getStart(source) + 1, end: node.getEnd() - 1, to }];
  });

  for (const { name, to } of renames)
    for (const pattern of usePatternsOf(name))
      for (const match of text.matchAll(pattern)) {
        const start = (match.index ?? 0) + (match[1]?.length ?? 0);

        if (!edits.some((edit) => edit.start === start)) edits.push({ start, end: start + name.length, to });
      }

  return edits
    .sort((first, second) => second.start - first.start)
    .reduce((result, { start, end, to }) => result.slice(0, start) + to + result.slice(end), text);
};
