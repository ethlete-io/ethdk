import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { Problem } from '../problem';
import { ResolvedProduct } from '../resolve-product';
import { perSource, sourceFileOf } from '../ts-source';

const HOLE = '\u0001';
const OPENS_A_NAME = /[-_:/[(.,]$/u;
const CONTINUES_A_NAME = /^[-_:/\]).,]/u;

const tsFilesIn = (dir: string) =>
  existsSync(dir)
    ? (readdirSync(dir, { recursive: true }) as string[])
        .filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts') && !path.endsWith('.spec.ts'))
        .map((path) => resolve(dir, path))
        .sort()
    : [];

const startsWithSpace = (node: ts.Expression): boolean => {
  if (loadTypeScript().isParenthesizedExpression(node)) return startsWithSpace(node.expression);
  if (loadTypeScript().isStringLiteralLike(node)) return node.text === '' || /^\s/u.test(node.text);
  if (loadTypeScript().isTemplateExpression(node)) return /^\s/u.test(node.head.text);
  if (loadTypeScript().isConditionalExpression(node))
    return startsWithSpace(node.whenTrue) && startsWithSpace(node.whenFalse);
  if (loadTypeScript().isBinaryExpression(node) && node.operatorToken.kind === loadTypeScript().SyntaxKind.PlusToken)
    return startsWithSpace(node.left);

  return false;
};

const classValuesIn = perSource((source) => {
  const values: string[] = [];
  const visit = (node: ts.Node) => {
    if (loadTypeScript().isTemplateExpression(node)) {
      const text =
        node.head.text +
        node.templateSpans
          .map((span) => (startsWithSpace(span.expression) ? ' ' : '') + HOLE + span.literal.text)
          .join('');

      if (text.includes('<'))
        values.push(...[...text.matchAll(/\bclass=["']([^"']*)/gu)].map(([, value]) => value ?? ''));
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(sourceFileOf(source));

  return values;
});

const gluedTokensIn = (value: string) =>
  value
    .split(/\s+/u)
    .filter((token) => token.includes(HOLE))
    .flatMap((token) => {
      const pieces = token.split(HOLE);

      return pieces.flatMap((piece, index) => {
        if (index === 0) return [];

        const before = pieces[index - 1] ?? '';
        const gluedBefore = before !== '' && !OPENS_A_NAME.test(before);
        const gluedAfter = piece !== '' && !CONTINUES_A_NAME.test(piece);

        return gluedBefore ? [before] : gluedAfter ? [piece] : [];
      });
    });

/**
 * A class in a part's `html` template with no space between it and a `${...}` interpolation. Tailwind's scanner reads the
 * class and the `${` as one candidate and emits no CSS for it. A class built by interpolation (`et-icon--${name}`, a
 * trailing `-`, `:` or `/`) is no complete class the scanner could read anyway, so it passes.
 */
export const gluedInterpolationsOf = (product: ResolvedProduct): Problem[] =>
  [
    ...new Set(product.parts.filter((part) => part.origin !== 'base').flatMap((part) => tsFilesIn(dirname(part.file)))),
  ].flatMap((file) =>
    [...new Set(classValuesIn(readFileSync(file, 'utf8')).flatMap(gluedTokensIn))].map((token) => ({
      rule: 'CLASS-GLUED-INTERPOLATION',
      file,
      message: `The class \`${token}\` is glued to a \`\${...}\` interpolation - Tailwind reads both as one candidate and emits no CSS for it; put a space between the class and the interpolation`,
    })),
  );
