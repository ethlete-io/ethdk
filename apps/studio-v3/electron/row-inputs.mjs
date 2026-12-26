import {
  BindingType,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  ThisReceiver,
  tmplAstVisitAll,
} from '@angular/compiler';

/** @import { AST, PropertyRead, TmplAstElement, TmplAstForLoopBlock, TmplAstIfBlockBranch, TmplAstLetDeclaration, TmplAstNode, TmplAstTemplate } from '@angular/compiler' */
/** @typedef {{ up: number; keys: string[] }} RowInputs */

/** @type {WeakMap<TmplAstNode[], Map<TmplAstElement, RowInputs>>} */
const known = new WeakMap();

/**
 * The inputs each element of a template binds to one row of a `@for` around it: `keys` their names, `up` how many `@for` lie between the element and that row.
 * Of several rows the one most inputs read counts, of equals the innermost; an input that reads more than one belongs to the innermost it reads.
 * @param {TmplAstNode[]} nodes
 */
export const rowInputsIn = (nodes) => {
  const before = known.get(nodes);
  if (before) return before;
  /** @type {Map<TmplAstElement, RowInputs>} */
  const found = new Map();
  /** The `@for` each name in reach gets its value from; 0 for a name that comes from none. @type {Map<string, number>} */
  let names = new Map();
  let depth = 0;
  /** @param {AST} expression */
  const rowOf = (expression) => {
    let row = 0;
    new (class extends CombinedRecursiveAstVisitor {
      /**
       * @override
       * @param {PropertyRead} read
       * @param {unknown} context
       */
      visitPropertyRead(read, context) {
        if (read.receiver instanceof ImplicitReceiver && !(read.receiver instanceof ThisReceiver))
          row = Math.max(row, names.get(read.name) ?? 0);
        super.visitPropertyRead(read, context);
      }
    })().visit(expression);

    return row;
  };
  /** @param {() => void} visit */
  const inBlock = (visit) => {
    const outer = names;
    names = new Map(names);
    visit();
    names = outer;
  };
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      /** @override @param {TmplAstElement} element */
      visitElement(element) {
        /** @type {Map<number, string[]>} */
        const byRow = new Map();
        for (const { name, type, value } of element.inputs) {
          const row = [BindingType.Property, BindingType.TwoWay].includes(type) ? rowOf(value) : 0;
          if (row) byRow.set(row, [...(byRow.get(row) ?? []), name]);
        }
        const [first] = [...byRow].sort(([a, one], [b, other]) => other.length - one.length || b - a);
        if (first) found.set(element, { up: depth - first[0], keys: first[1] });
        super.visitElement(element);
      }
      /** @override @param {TmplAstForLoopBlock} block */
      visitForLoopBlock(block) {
        inBlock(() => {
          depth += 1;
          for (const { name } of block.contextVariables) names.set(name, 0);
          names.set(block.item.name, depth);
          this.visitAllTemplateNodes(block.children);
          depth -= 1;
        });
        if (block.empty) inBlock(() => this.visitAllTemplateNodes(block.empty?.children ?? []));
      }
      /** @override @param {TmplAstIfBlockBranch} branch */
      visitIfBlockBranch(branch) {
        inBlock(() => {
          if (branch.expressionAlias && branch.expression)
            names.set(branch.expressionAlias.name, rowOf(branch.expression));
          super.visitIfBlockBranch(branch);
        });
      }
      /** @override @param {TmplAstTemplate} template */
      visitTemplate(template) {
        inBlock(() => {
          for (const { name } of template.variables) names.set(name, 0);
          super.visitTemplate(template);
        });
      }
      /** @override @param {TmplAstLetDeclaration} declaration */
      visitLetDeclaration(declaration) {
        names.set(declaration.name, rowOf(declaration.value));
      }
    })(),
    nodes,
  );
  known.set(nodes, found);

  return found;
};
