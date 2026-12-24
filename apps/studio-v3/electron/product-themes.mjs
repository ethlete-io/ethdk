import { join } from 'node:path';
import ts from 'typescript';

/** The SDK themes of a product with the SDK base, in the form an app registers and the theme generators of `@ethlete/core` read. */
export const THEMES_FILE = join('foundations', 'colors', 'themes.ts');

const literalOf = (value) => {
  if (Array.isArray(value)) return `[${value.map(literalOf).join(', ')}]`;
  if (value && typeof value === 'object')
    return `{ ${Object.entries(value)
      .map(([key, item]) => `${key}: ${literalOf(item)}`)
      .join(', ')} }`;

  return typeof value === 'string' ? `'${value}'` : String(value);
};

const listOf = (themes) => themes.map((theme) => `  ${literalOf(theme)},\n`).join('');

/** The text of `THEMES_FILE` for `{ colorThemes, surfaceThemes }`. */
export const themesTextOf = ({
  colorThemes,
  surfaceThemes,
}) => `import { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const THEMES: ColorTheme[] = [
${listOf(colorThemes)}];

export const SURFACE_THEMES: SurfaceTheme[] = [
${listOf(surfaceThemes)}];
`;

const valueOf = (node) => {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return valueOf(node.expression);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -valueOf(node.operand);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(valueOf);
  if (ts.isObjectLiteralExpression(node) && node.properties.every(ts.isPropertyAssignment))
    return Object.fromEntries(node.properties.map(({ name, initializer }) => [name.text, valueOf(initializer)]));

  throw new Error(`themes.ts darf nur feste Werte enthalten, nicht "${node.getText()}"`);
};

const themesIn = (text) => {
  const source = ts.createSourceFile('themes.ts', text, ts.ScriptTarget.Latest, true);
  const lists = new Map(
    source.statements
      .filter(ts.isVariableStatement)
      .flatMap(({ declarationList }) => declarationList.declarations)
      .map(({ name, initializer }) => [name.getText(), initializer]),
  );
  const listNamed = (name) => {
    const list = lists.get(name);
    if (!list) throw new Error(`themes.ts braucht "${name}"`);

    return valueOf(list);
  };

  return { surfaceThemes: listNamed('SURFACE_THEMES'), colorThemes: listNamed('THEMES') };
};

const TRIPLET = /^\d{1,3} \d{1,3} \d{1,3}$/u;

const hexOf = (value, where) => {
  const channels = TRIPLET.test(value) ? value.split(' ').map(Number) : [256];
  if (channels.some((channel) => channel > 255)) throw new Error(`themes.ts: ${where} muss wie "12 34 56" sein`);

  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
};

const colorsOf = ({ surfaceThemes, colorThemes }) => {
  const named = (themes, name) => {
    const theme = themes.find((candidate) => candidate.name === name);
    if (!theme) throw new Error(`themes.ts braucht das Theme "${name}"`);

    return theme;
  };
  const fillOf = (name) => hexOf(named(colorThemes, name).primary?.color?.default, name);
  const page = named(surfaceThemes, 'page');

  return {
    primary: fillOf('primary'),
    accent: fillOf('accent'),
    background: hexOf(page.background, 'page.background'),
    surface: hexOf(named(surfaceThemes, 'card').background, 'card.background'),
    border: hexOf(page.border, 'page.border'),
    text: hexOf(page.color, 'page.color'),
    textMuted: hexOf(page.colorMuted, 'page.colorMuted'),
    success: fillOf('success'),
    warning: fillOf('warning'),
    danger: fillOf('danger'),
  };
};

/** The adopted palette `data` of `colors.json` with the colours of the text of `THEMES_FILE`, never its own. */
export const withThemeColors = (data, themesText) => {
  const themes = themesIn(themesText);
  const material = data?.colors?.material;

  return { data: { ...data, colors: { ...colorsOf(themes), ...(material && { material }) } }, themes };
};
