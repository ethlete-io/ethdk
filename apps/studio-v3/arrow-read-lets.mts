import {
  CombinedRecursiveAstVisitor,
  parseTemplate,
  R3TargetBinder,
  SelectorMatcher,
  tmplAstVisitAll,
  TmplAstLetDeclaration,
  type ArrowFunction,
  type LiteralMap,
  type PropertyRead,
} from '@angular/compiler';

/** `content` with a second `@let` beside each one an arrow function reads, and the arrow functions reading that one. */
export const withArrowReadLets = (content: string) => {
  // Workaround: @oxc-angular/vite (0.0.46 to 0.0.48) does not store a `@let` that its own view and an arrow function
  // read, so the arrow function gets undefined. A `@let` that only arrow functions read is stored.
  if (!content.includes('@let') || !content.includes('=>')) return content;
  const { nodes, errors } = parseTemplate(content, 'lets.html', { preserveWhitespaces: true });
  if (errors?.length) return content;
  const bound = new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
  const edits: { at: number; end: number; text: string }[] = [];
  const copied = new Set<TmplAstLetDeclaration>();
  const shorthands = new Set<unknown>();
  let suffix = '_stored';
  while (content.includes(suffix)) suffix += '_';
  let parameters: string[] | null = null;
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      override visitArrowFunction(arrow: ArrowFunction, context: unknown) {
        const outer = parameters;
        parameters = [...(outer ?? []), ...arrow.parameters.map(({ name }) => name)];
        super.visitArrowFunction(arrow, context);
        parameters = outer;
      }
      override visitLiteralMap(map: LiteralMap, context: unknown) {
        map.keys.forEach((key, index) => {
          if (key.kind === 'property' && key.isShorthandInitialized) shorthands.add(map.values[index]);
        });
        super.visitLiteralMap(map, context);
      }
      override visitPropertyRead(read: PropertyRead, context: unknown) {
        const target = bound.getExpressionTarget(read);
        const { start: at, end } = read.nameSpan;
        // Angular counts an HTML entity in an attribute as one character, so a read after one is not where its span says.
        const isInPlace = content.slice(at, end) === read.name && !/[\w$]/u.test(content[end] ?? '');
        if (parameters && !parameters.includes(read.name) && isInPlace && target instanceof TmplAstLetDeclaration) {
          copied.add(target);
          edits.push({ at, end, text: `${shorthands.has(read) ? `${read.name}: ` : ''}${read.name}${suffix}` });
        }
        super.visitPropertyRead(read, context);
      }
    })(),
    nodes,
  );
  for (const { name, sourceSpan } of copied) {
    const at = sourceSpan.end.offset;
    edits.push({ at, end: at, text: `${content[at - 1] === ';' ? '' : ';'}@let ${name}${suffix} = ${name};` });
  }

  return edits
    .sort((a, b) => b.at - a.at)
    .reduce((text, { at, end, text: edit }) => text.slice(0, at) + edit + text.slice(end), content);
};
