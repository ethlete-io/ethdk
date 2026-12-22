import {
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  parseTemplate,
  Call,
  PropertyRead,
  TmplAstElement,
} from '@angular/compiler';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';

/** The ids of the data sets under `<productDir>/data`; none without the folder. */
export const dataSetIdsIn = (productDir) => {
  try {
    return readdirSync(join(productDir, 'data'))
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.slice(0, -'.json'.length))
      .sort();
  } catch {
    return [];
  }
};

const isOwn = (receiver) => receiver instanceof ImplicitReceiver;

const attributeOf = (element, name) => element.attributes.find((attribute) => attribute.name === name)?.value.trim();

/** The outermost elements of one row, through `ng-container` and control flow blocks. */
const rowElementsOf = (nodes) =>
  nodes.flatMap((node) =>
    node instanceof TmplAstElement && node.name !== 'ng-container'
      ? [node]
      : rowElementsOf(node.children ?? node.branches ?? node.groups ?? []),
  );

/**
 * What a template reads from the data sets `ids` through their members: `sets`, the ids it calls anywhere, and `loops`, each `@for`
 * over one as `{ set, sectionId, fields, imageFields, elements }`, `elements` the outermost elements of a row; `foreign`, the
 * members a `@for` calls that are neither a set nor declared in the template. Empty when `html`
 * does not parse.
 */
export function dataReadsOf(html, ids) {
  const byMember = new Map(ids.map((id) => [dataMemberOf(id), id]));
  const sets = new Set();
  const loops = [];
  const foreign = new Set();
  const lets = new Set();
  const { nodes, errors } = parseTemplate(html, 'data.html', { preserveWhitespaces: true });
  if (errors?.length) return { sets, loops, foreign };
  const setOf = ({ receiver }) =>
    receiver instanceof PropertyRead && isOwn(receiver.receiver) ? byMember.get(receiver.name) : undefined;
  const firstSetIn = (expression) => {
    let found;
    new (class extends CombinedRecursiveAstVisitor {
      visitCall(call, context) {
        found ??= setOf(call);
        super.visitCall(call, context);
      }
    })().visit(expression);

    return found;
  };
  const items = [];
  let sectionId = '';
  let kind = 'fields';
  const addField = ({ receiver, name }) => {
    if (!(receiver instanceof PropertyRead) || !isOwn(receiver.receiver)) return;
    const loop = items.findLast((item) => item.name === receiver.name)?.loop;
    loop?.fields.add(name);
    if (kind === 'imageFields') loop?.imageFields.add(name);
  };
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitElement(element) {
      const outer = sectionId;
      sectionId ||= attributeOf(element, 'data-section') ?? '';
      const image = element.name === 'studio-media' && element.inputs.find(({ name }) => name === 'asset');
      if (image) {
        kind = 'imageFields';
        this.visit(image.value);
        kind = 'fields';
      }
      super.visitElement(element);
      sectionId = outer;
    }
    visitForLoopBlock(block) {
      const set = firstSetIn(block.expression);
      const elements = rowElementsOf(block.children);
      const loop = set && { set, sectionId, fields: new Set(), imageFields: new Set(), elements };
      if (loop) loops.push(loop);
      const called = block.expression.ast instanceof Call ? block.expression.ast.receiver : null;
      if (called instanceof PropertyRead && isOwn(called.receiver) && !byMember.has(called.name)) {
        if (!items.some((item) => item.name === called.name)) foreign.add(called.name);
      }
      items.push({ name: block.item.name, loop });
      super.visitForLoopBlock(block);
      items.pop();
    }
    visitLetDeclaration(declaration) {
      lets.add(declaration.name);
      super.visitLetDeclaration(declaration);
    }
    visitCall(call, context) {
      const set = setOf(call);
      if (set) sets.add(set);
      super.visitCall(call, context);
    }
    visitPropertyRead(read, context) {
      addField(read);
      super.visitPropertyRead(read, context);
    }
    visitSafePropertyRead(read, context) {
      addField(read);
      super.visitSafePropertyRead(read, context);
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return {
    sets,
    foreign: foreign.difference(lets),
    loops: loops.map((loop) => ({ ...loop, fields: [...loop.fields], imageFields: [...loop.imageFields] })),
  };
}

const GENERATED_MEMBER = /^ {2}protected readonly ([\w$]+) = injectStudioRows\('([a-z0-9-]+)'\);\n/gmu;

/** The class `body` (from its `{`) with one member per data set of `ids` that the template (`sets`) or the body itself reads and the body does not declare; a generated member nothing reads any more is gone. */
export function withDataMembersOf(body, sets, ids) {
  const own = body.replace(GENERATED_MEMBER, (line, name, id) => (name === dataMemberOf(id) ? '' : line));
  const members = ids
    .filter((id) => sets.has(id) || new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'u').test(own))
    .filter((id) => !new RegExp(`^ {2}(?:[a-z]+ +)*${dataMemberOf(id)}\\b *[=:(!]`, 'mu').test(own))
    .map((id) => `  protected readonly ${dataMemberOf(id)} = injectStudioRows('${id}');\n`);
  if (!members.length) return own === '{\n}\n' ? '{}\n' : own;

  return own.replace(/^\{[ \t]*\n?/u, () => `{\n${members.join('')}`);
}
