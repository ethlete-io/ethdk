import { ASTWithSource, BindingType, parseTemplate, TmplAstElement, TmplAstForLoopBlock } from '@angular/compiler';
import type { TmplAstNode } from '@angular/compiler';
import ts from 'typescript';
import { templatesOf } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

const drawsSpacingBar = (nodes: TmplAstNode[], item: string): boolean =>
  nodes.some((node) => {
    if (node instanceof TmplAstForLoopBlock) return false;
    if (
      node instanceof TmplAstElement &&
      node.inputs.some(({ type, name, value }) => {
        const expression = value instanceof ASTWithSource ? (value.source ?? '') : '';

        return (
          type === BindingType.Style &&
          (name === 'width' || name === 'height') &&
          /var\(\s*--et-spacing\s*\)/u.test(expression) &&
          expression.split(/[^\w$]+/u).includes(item)
        );
      })
    )
      return true;

    return drawsSpacingBar(nestedOf(node), item);
  });

const spacingLoopOf = (nodes: TmplAstNode[]): TmplAstForLoopBlock | undefined => {
  for (const node of nodes) {
    if (node instanceof TmplAstForLoopBlock && drawsSpacingBar(node.children, node.item.name)) return node;
    const loop = spacingLoopOf(nestedOf(node));
    if (loop) return loop;
  }

  return undefined;
};

const arrayOf = (expression: ts.Expression | undefined): ts.ArrayLiteralExpression | undefined => {
  if (!expression) return undefined;
  if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression) || ts.isParenthesizedExpression(expression))
    return arrayOf(expression.expression);

  return ts.isArrayLiteralExpression(expression) ? expression : undefined;
};

export const spacingFactorsOf = (source: string): number[] | undefined => {
  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    const expression = errors?.length ? undefined : spacingLoopOf(nodes)?.expression.source?.trim();
    if (!expression) continue;

    const file = ts.createSourceFile('direction.component.ts', source, ts.ScriptTarget.Latest);
    for (const statement of file.statements) {
      if (!ts.isClassDeclaration(statement)) continue;
      const field = statement.members.find(
        (member): member is ts.PropertyDeclaration =>
          ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name) && member.name.text === expression,
      );
      const factors = arrayOf(field?.initializer)?.elements.map((element) =>
        ts.isNumericLiteral(element) ? Number(element.text) : Number.NaN,
      );
      if (factors?.every(Number.isFinite)) return factors;
    }
  }

  return undefined;
};
