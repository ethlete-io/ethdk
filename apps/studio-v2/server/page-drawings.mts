import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import type { PartCase } from '../src/app/part-cases.types.ts';
import { type LegacyBoard, legacyCasesOf, readPartCases } from './part-cases.mts';
import { productWidthsOf } from './product-widths.mts';
import { readJson } from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';

export type PageDrawing = {
  id: string;
  label: string;
  inputs: Record<string, unknown>;
  width: { name: string; width: number } | null;
};
export type PageDrawingsSource = 'legacy-board' | 'cases' | 'switches' | 'base';
export type PageDrawings = { product: string; part: string; source: PageDrawingsSource; drawings: PageDrawing[] };
export type BoardLoader = (entry: string) => Promise<{ default?: Partial<LegacyBoard> }>;

const nativeImport: BoardLoader = (entry) => import(/* @vite-ignore */ pathToFileURL(entry).href);

const literalOf = (node: ts.Expression): unknown => {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node))
    return literalOf(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literalOf);
  if (ts.isObjectLiteralExpression(node))
    return Object.fromEntries(
      node.properties.map((property) => {
        if (
          !ts.isPropertyAssignment(property) ||
          !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
        )
          throw new Error(`switches holds a property that is not a plain literal: ${property.getText()}`);
        return [property.name.text, literalOf(property.initializer)];
      }),
    );
  throw new Error(`switches holds a value that is not a plain literal: ${node.getText()}`);
};

/** The `export const switches = { … } as const` literal of a part source, or null when it declares none. */
export const switchesOfSource = (source: string): Record<string, unknown[]> | null => {
  const file = ts.createSourceFile(DIRECTION_ENTRY, source, ts.ScriptTarget.Latest, true);
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) continue;
    const declaration = statement.declarationList.declarations.find(
      ({ name }) => ts.isIdentifier(name) && name.text === 'switches',
    );
    if (!declaration?.initializer) continue;
    const value = literalOf(declaration.initializer);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('switches must be an object of value lists.');
    return Object.fromEntries(Object.entries(value).map(([key, values]) => [key, Array.isArray(values) ? values : []]));
  }
  return null;
};

export type SubPartCases = { part: string; cases: string[] };
export type NewCaseHome = 'page-switch' | `sub-part:${string}` | 'none';

/**
 * Where a new case `caseKey` of a page goes: `page-switch` when a page switch carries it, else `sub-part:<part>` of
 * the first sub-part that draws it, else `none` (a new full drawing of the page is never an answer).
 */
export const newCaseHomeOf = (
  switches: Record<string, unknown[]> | null,
  subParts: SubPartCases[],
  caseKey: string,
): NewCaseHome => {
  if (switches && Object.hasOwn(switches, caseKey)) return 'page-switch';
  const owner = subParts.find(({ cases }) => cases.includes(caseKey));
  return owner ? `sub-part:${owner.part}` : 'none';
};

const combinationsOf = (switches: Record<string, unknown[]>) =>
  Object.entries(switches).reduce<Record<string, unknown>[]>(
    (combinations, [key, values]) =>
      combinations.flatMap((combination) => values.map((value) => ({ ...combination, [key]: value }))),
    [{}],
  );

const inputsLabelOf = (inputs: Record<string, unknown>) =>
  Object.entries(inputs)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

/**
 * Every drawing of the merged page or part `part` of `product`: the states of a legacy board (states + grid), the
 * cases of a `cases.json`, or each combination of its `switches`. A drawing's width is set when its grid column or
 * `width` input names one of the product's widths. Resolves null when the part is not merged or has no board.
 * `loadBoard` loads a legacy board module (the Vite server passes `ssrLoadModule`).
 */
export const pageDrawingsOf = async (
  designRoot: string,
  product: string,
  part: string,
  loadBoard: BoardLoader = nativeImport,
): Promise<PageDrawings | null> => {
  const productDir = join(designRoot, product);
  const mergedFile = join(productDir, 'merged.json');
  if (!existsSync(mergedFile) || !Object.hasOwn(readJson<Record<string, unknown>>(mergedFile), part)) return null;

  const widths = productWidthsOf(designRoot, product);
  const widthOf = (...names: unknown[]) => {
    const found = widths.find(({ name }) => names.includes(name));
    return found ? { name: found.name, width: found.width } : null;
  };
  const fromCases = (cases: PartCase[]): PageDrawing[] =>
    cases.map(({ id, row, column, inputs }) => ({
      id,
      label: row === id && column === 'rest' ? id : `${row} · ${column}`,
      inputs,
      width: widthOf(column, inputs['width']),
    }));

  const partDir = join(productDir, part);
  const legacy = join(partDir, `${basename(part)}.ts`);
  const entry = join(partDir, DIRECTION_ENTRY);
  if (!existsSync(entry) && existsSync(legacy)) {
    const board = (await loadBoard(legacy)).default;
    if (!board?.states || !board.grid) return null;
    return {
      product,
      part,
      source: 'legacy-board',
      drawings: fromCases(legacyCasesOf({ states: board.states, grid: board.grid })),
    };
  }
  if (!existsSync(entry)) return null;

  const inventory = join(partDir, 'cases.json');
  if (existsSync(inventory)) {
    const listed = readJson<Partial<PartCase>[]>(inventory);
    const named = (key: 'surface' | 'color') =>
      listed.flatMap(({ theme }) => (typeof theme?.[key] === 'string' ? [theme[key]] : []));
    const cases = readPartCases({ inventory, themes: { surface: named('surface'), color: named('color') } });
    return { product, part, source: 'cases', drawings: fromCases(cases) };
  }

  const switches = switchesOfSource(readFileSync(entry, 'utf8'));
  if (!switches)
    return { product, part, source: 'base', drawings: [{ id: 'base', label: 'base', inputs: {}, width: null }] };

  return {
    product,
    part,
    source: 'switches',
    drawings: combinationsOf(switches).map((inputs) => ({
      id: inputsLabelOf(inputs) || 'base',
      label: inputsLabelOf(inputs) || 'base',
      inputs,
      width: widthOf(inputs['width']),
    })),
  };
};
