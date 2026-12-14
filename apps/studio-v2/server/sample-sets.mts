import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';

export const SAMPLE_MEDIA_DIR = 'media';

export const unwrapped = (node: ts.Expression): ts.Expression =>
  ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isParenthesizedExpression(node)
    ? unwrapped(node.expression)
    : node;

export const propertyNameOf = (name: ts.PropertyName) =>
  ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : null;

export type SampleSet = { records: string; shape: string; names: string[]; imageFields: string[]; images: number };

/** The product's sample record files: the file, its shape, record names, image fields and image count. */
export const sampleRecordSetsOf = (designRoot: string, product: string): SampleSet[] => {
  const sampleDir = join(designRoot, product, SAMPLE_DATA_DIR);
  if (!existsSync(sampleDir)) return [];

  return readdirSync(sampleDir)
    .filter((file) => file.endsWith('.ts') && file !== SAMPLE_SHAPES)
    .sort()
    .flatMap((file) => {
      const source = ts.createSourceFile(
        file,
        readFileSync(join(sampleDir, file), 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      const mediaBindings = new Set(
        source.statements
          .filter(ts.isImportDeclaration)
          .filter(
            (statement) =>
              ts.isStringLiteral(statement.moduleSpecifier) &&
              statement.moduleSpecifier.text.startsWith(`./${SAMPLE_MEDIA_DIR}/`),
          )
          .flatMap((statement) => (statement.importClause?.name ? [statement.importClause.name.text] : [])),
      );
      const exported = source.statements.find(ts.isExportAssignment);
      const records = exported ? unwrapped(exported.expression) : null;
      if (!records || !ts.isObjectLiteralExpression(records)) return [];

      const entries = records.properties.filter(ts.isPropertyAssignment);
      const imageFields = new Set<string>();
      let images = 0;
      for (const entry of entries) {
        const record = unwrapped(entry.initializer);
        if (!ts.isObjectLiteralExpression(record)) continue;
        for (const field of record.properties.filter(ts.isPropertyAssignment)) {
          const value = unwrapped(field.initializer);
          const key = propertyNameOf(field.name);
          if (key && ts.isIdentifier(value) && mediaBindings.has(value.text)) {
            imageFields.add(key);
            images++;
          }
        }
      }
      const names = entries.map((entry) => propertyNameOf(entry.name)).filter((name) => name !== null);
      const shape = /\bsatisfies\s+Record<\s*string\s*,\s*(\w+)\s*>/u.exec(source.text)?.[1] ?? '<Type>';

      return [{ records: file.slice(0, -3), shape, names, imageFields: [...imageFields], images }];
    });
};

/** The product's sample record files that carry images. */
export const sampleSetsOf = (designRoot: string, product: string): SampleSet[] =>
  sampleRecordSetsOf(designRoot, product).filter(({ images }) => images > 0);

/** The field names `shapes.ts` declares for a shape, or an empty list when it declares none. */
export const shapeFieldsOf = (designRoot: string, product: string, shape: string): string[] => {
  const file = join(designRoot, product, SAMPLE_DATA_DIR, SAMPLE_SHAPES);
  if (!existsSync(file)) return [];

  const source = ts.createSourceFile(SAMPLE_SHAPES, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const declaration = source.statements
    .filter(
      (statement): statement is ts.TypeAliasDeclaration | ts.InterfaceDeclaration =>
        ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement),
    )
    .find((statement) => statement.name.text === shape);
  const members = !declaration
    ? []
    : ts.isInterfaceDeclaration(declaration)
      ? declaration.members
      : ts.isTypeLiteralNode(declaration.type)
        ? declaration.type.members
        : [];

  return members.flatMap((member) => {
    const name = member.name ? propertyNameOf(member.name) : null;

    return name ? [`${name}${member.questionToken ? '?' : ''}`] : [];
  });
};
