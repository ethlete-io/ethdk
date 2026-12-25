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

export const themesIn = (text) => {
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
  const named = (themes, name) => themes.find((theme) => theme.name === name);
  const fillOf = (theme) => {
    const fill = theme?.primary.color.default;

    return fill?.includes('%') ? undefined : fill;
  };
  const semantic = (type, name = type) => colorThemes.find((theme) => theme.type === type) ?? named(colorThemes, name);
  const ground = surfaceThemes.find((theme) => theme.isDefault) ?? named(surfaceThemes, 'page');
  const next =
    ground && surfaceThemes.find((theme) => theme.type === ground.type && theme.elevation === ground.elevation + 1);
  const channels = {
    primary: fillOf(colorThemes.find((theme) => theme.isDefault) ?? named(colorThemes, 'primary')),
    accent: fillOf(named(colorThemes, 'accent')),
    background: ground?.background,
    surface: next?.background,
    border: ground?.border,
    text: ground?.color,
    textMuted: ground?.colorMuted,
    success: fillOf(semantic('success')),
    warning: fillOf(semantic('warning')),
    danger: fillOf(semantic('error', 'danger')),
  };

  return Object.fromEntries(
    Object.entries(channels)
      .filter(([, value]) => value !== undefined)
      .map(([role, value]) => [role, hexOf(value, role)]),
  );
};

/** The adopted palette `data` of `colors.json` with the colours of the text of `THEMES_FILE`, never its own. */
export const withThemeColors = (data, themesText) => {
  const themes = themesIn(themesText);
  const material = data?.colors?.material;

  return { data: { ...data, colors: { ...colorsOf(themes), ...(material && { material }) } }, themes };
};
