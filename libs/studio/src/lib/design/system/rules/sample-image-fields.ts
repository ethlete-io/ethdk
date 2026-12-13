import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { ResolvedProduct } from '../resolve-product';
import { sourceFileOf } from '../ts-source';

const SAMPLE_DATA_DIR = 'sample-data';
const SAMPLE_SHAPES = 'shapes.ts';
const SAMPLE_MEDIA_PREFIX = './media/';

const unwrapped = (node: ts.Expression): ts.Expression => {
  const syntax = loadTypeScript();

  return syntax.isSatisfiesExpression(node) || syntax.isAsExpression(node) || syntax.isParenthesizedExpression(node)
    ? unwrapped(node.expression)
    : node;
};

const nameOf = (name: ts.PropertyName) => {
  const syntax = loadTypeScript();

  return syntax.isIdentifier(name) || syntax.isStringLiteral(name) ? name.text : null;
};

const imageFieldsOfFile = (text: string) => {
  const syntax = loadTypeScript();
  const source = sourceFileOf(text);
  const mediaBindings = new Set(
    source.statements
      .filter(syntax.isImportDeclaration)
      .filter(
        (statement) =>
          syntax.isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text.startsWith(SAMPLE_MEDIA_PREFIX),
      )
      .flatMap((statement) => (statement.importClause?.name ? [statement.importClause.name.text] : [])),
  );
  const exported = source.statements.find(syntax.isExportAssignment);
  const records = exported ? unwrapped(exported.expression) : null;
  const fields = new Set<string>();

  if (!records || !syntax.isObjectLiteralExpression(records)) return fields;

  for (const entry of records.properties.filter(syntax.isPropertyAssignment)) {
    const record = unwrapped(entry.initializer);

    if (!syntax.isObjectLiteralExpression(record)) continue;

    for (const field of record.properties.filter(syntax.isPropertyAssignment)) {
      const value = unwrapped(field.initializer);
      const key = nameOf(field.name);

      if (key && syntax.isIdentifier(value) && mediaBindings.has(value.text)) fields.add(key);
    }
  }

  return fields;
};

/** The field names the product's sample records fill with an imported media file. */
export const imageFieldsOf = (product: ResolvedProduct): Set<string> => {
  const dir = join(product.dir, SAMPLE_DATA_DIR);

  if (!existsSync(dir)) return new Set();

  return new Set(
    readdirSync(dir)
      .filter((file) => file.endsWith('.ts') && file !== SAMPLE_SHAPES)
      .flatMap((file) => [...imageFieldsOfFile(readFileSync(join(dir, file), 'utf8'))]),
  );
};
