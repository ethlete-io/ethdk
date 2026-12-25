import {
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  parseTemplate,
  Call,
  PropertyRead,
  TmplAstElement,
} from '@angular/compiler';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';
import { onceByContent } from './by-content.mjs';
import { sdkRowsOf } from './sdk-hosts.mjs';

/** @import { AST, ASTWithSource, SafePropertyRead, TmplAstForLoopBlock, TmplAstLetDeclaration, TmplAstNode, TmplAstReference, TmplAstTemplate, TmplAstVariable } from '@angular/compiler' */
/** @typedef {{ set: string; sectionId: string }} Read */
/** @typedef {{ set: string; sectionId: string; fields: Set<string>; imageFields: Set<string>; isRows: boolean; elements: TmplAstElement[] }} Loop */

const ROUND_FOLDER = /(?:^|\/)(?:pages|components)\/[^/]+\/[a-z0-9-]+-round-[1-9]\d*$/u;

/**
 * The file with the own data sets of the variant or alternative of a round that `file` (its template or class) belongs to; null for any other file.
 * @param {string} file
 */
export const ownSetsFileOf = (file) => {
  const dir = dirname(file);

  return ROUND_FOLDER.test(dir.replaceAll('\\', '/'))
    ? join(dir, 'data', `${basename(file).split('.')[0]}.json`)
    : null;
};

/**
 * @param {string | null} file
 * @returns {string[]}
 */
const ownSetIdsIn = (file) => {
  try {
    return file ? Object.keys(JSON.parse(readFileSync(file, 'utf8')).sets) : [];
  } catch {
    return [];
  }
};

/**
 * The ids of the data sets under `<productDir>/data`, and with `file` also those its variant or alternative brings along.
 * @param {string} productDir
 * @param {string | null} [file]
 */
export const dataSetIdsIn = (productDir, file = null) => {
  const own = ownSetIdsIn(file && ownSetsFileOf(file));
  /** @type {string[]} */
  let stored = [];
  try {
    stored = readdirSync(join(productDir, 'data'))
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length));
  } catch {
    // A product without data sets has no such folder.
  }

  return [...new Set([...stored, ...own])].sort();
};

/** @param {AST} receiver */
const isOwn = (receiver) => receiver instanceof ImplicitReceiver;

/**
 * @param {TmplAstElement} element
 * @param {string} name
 */
const attributeOf = (element, name) => element.attributes.find((attribute) => attribute.name === name)?.value.trim();

/**
 * @param {TmplAstNode} node
 * @returns {TmplAstNode[]}
 */
const innerNodesOf = (node) => {
  if ('children' in node) return /** @type {TmplAstNode[]} */ (node.children);
  if ('branches' in node) return /** @type {TmplAstNode[]} */ (node.branches);

  return 'groups' in node ? /** @type {TmplAstNode[]} */ (node.groups) : [];
};

/**
 * The outermost elements of one row, through `ng-container` and control flow blocks.
 * @param {TmplAstNode[]} nodes
 * @returns {TmplAstElement[]}
 */
const rowElementsOf = (nodes) =>
  nodes.flatMap((node) =>
    node instanceof TmplAstElement && node.name !== 'ng-container' ? [node] : rowElementsOf(innerNodesOf(node)),
  );

const ROW_KEEPING = new Set(['filter', 'slice', 'concat', 'toReversed', 'toSorted']);

/**
 * Whether `expression` gives the rows of a set themselves; a function that takes the set may return rows of its own.
 * @param {AST} expression
 * @param {(call: Call) => string | undefined} setOf
 * @returns {boolean}
 */
const givesRows = (expression, setOf) => {
  if (!(expression instanceof Call)) return false;
  if (setOf(expression)) return true;
  const { receiver } = expression;

  return receiver instanceof PropertyRead && ROW_KEEPING.has(receiver.name) && givesRows(receiver.receiver, setOf);
};

/**
 * What a template reads from the data sets `ids` through their members: `sets`, the ids it calls or hands on anywhere, `reads`, each of these places as `{ set, sectionId }`, and `loops`, each `@for`
 * or SDK row template over one as `{ set, sectionId, fields, imageFields, isRows, elements }`, `elements` the outermost elements of a row, `isRows` whether they are the rows of the set itself; `foreign`, the
 * members such a loop calls that are neither a set nor declared in the template. Empty when `html`
 * does not parse.
 * @param {string} html
 * @param {string[]} ids
 */
export const dataReadsOf = onceByContent((/** @type {string} */ html, /** @type {string[]} */ ids) => {
  const byMember = new Map(ids.map((id) => [dataMemberOf(id), id]));
  /** @type {Set<string>} */
  const sets = new Set();
  /** @type {Loop[]} */
  const loops = [];
  /** @type {Set<string>} */
  const foreign = new Set();
  /** @type {Set<string>} */
  const lets = new Set();
  /** @type {Set<string>} */
  const declared = new Set();
  /** @type {{ name: string; sectionId: string }[]} */
  const properties = [];
  /** @type {Read[]} */
  const reads = [];
  const { nodes, errors } = parseTemplate(html, 'data.html', { preserveWhitespaces: true });
  if (errors?.length) return { sets, reads, loops: [], foreign };
  /** @param {Call} call */
  const setOf = ({ receiver }) =>
    receiver instanceof PropertyRead && isOwn(receiver.receiver) ? byMember.get(receiver.name) : undefined;
  /** @param {AST} expression */
  const firstSetIn = (expression) => {
    /** @type {string | undefined} */
    let found;
    new (class extends CombinedRecursiveAstVisitor {
      /**
       * @override
       * @param {Call} call
       * @param {unknown} context
       */
      visitCall(call, context) {
        found ??= setOf(call);
        super.visitCall(call, context);
      }
    })().visit(expression);

    return found;
  };
  /** @type {{ name: string; loop: Loop | undefined }[]} */
  const items = [];
  let sectionId = '';
  let kind = 'fields';
  /** @param {PropertyRead | SafePropertyRead} read */
  const addField = ({ receiver, name }) => {
    if (!(receiver instanceof PropertyRead) || !isOwn(receiver.receiver)) return;
    const loop = items.filter((item) => item.name === receiver.name).at(-1)?.loop;
    loop?.fields.add(name);
    if (kind === 'imageFields') loop?.imageFields.add(name);
  };
  /** @param {ASTWithSource} expression @param {TmplAstNode[]} children */
  const loopOf = (expression, children) => {
    const set = firstSetIn(expression);
    const called = expression.ast instanceof Call ? expression.ast.receiver : null;
    if (called instanceof PropertyRead && isOwn(called.receiver) && !byMember.has(called.name)) {
      if (!items.some((item) => item.name === called.name)) foreign.add(called.name);
    }
    if (!set) return undefined;
    /** @type {Loop} */
    const loop = {
      set,
      sectionId,
      fields: new Set(),
      imageFields: new Set(),
      isRows: givesRows(expression.ast, setOf),
      elements: rowElementsOf(children),
    };
    loops.push(loop);

    return loop;
  };
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    /**
     * @override
     * @param {TmplAstElement} element
     */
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
    /**
     * @override
     * @param {TmplAstForLoopBlock} block
     */
    visitForLoopBlock(block) {
      const loop = loopOf(block.expression, block.children);
      items.push({ name: block.item.name, loop });
      super.visitForLoopBlock(block);
      items.pop();
    }
    /**
     * @override
     * @param {TmplAstTemplate} template
     */
    visitTemplate(template) {
      const outer = items.length;
      const rows = sdkRowsOf(template);
      if (rows) {
        const loop = loopOf(rows.rows, template.children);
        items.push(...rows.items.map((name) => ({ name, loop })));
      }
      super.visitTemplate(template);
      items.length = outer;
    }
    /**
     * @override
     * @param {TmplAstLetDeclaration} declaration
     */
    visitLetDeclaration(declaration) {
      lets.add(declaration.name);
      super.visitLetDeclaration(declaration);
    }
    /**
     * @override
     * @param {TmplAstReference} reference
     */
    visitReference({ name }) {
      declared.add(name);
    }
    /**
     * @override
     * @param {TmplAstVariable} variable
     */
    visitVariable({ name }) {
      declared.add(name);
    }
    /**
     * @override
     * @param {Call} call
     * @param {unknown} context
     */
    visitCall(call, context) {
      const set = setOf(call);
      if (set) reads.push({ set, sectionId });
      super.visitCall(call, context);
    }
    /**
     * @override
     * @param {PropertyRead} property
     * @param {unknown} context
     */
    visitPropertyRead(property, context) {
      addField(property);
      if (isOwn(property.receiver)) properties.push({ name: property.name, sectionId });
      super.visitPropertyRead(property, context);
    }
    /**
     * @override
     * @param {SafePropertyRead} read
     * @param {unknown} context
     */
    visitSafePropertyRead(read, context) {
      addField(read);
      super.visitSafePropertyRead(read, context);
    }
  })();
  for (const node of nodes) visitor.visit(node);
  for (const { name, sectionId: at } of properties) {
    const set = byMember.get(name);
    if (set && !declared.has(name) && !lets.has(name)) reads.push({ set, sectionId: at });
  }
  for (const { set } of reads) sets.add(set);

  return {
    sets,
    reads,
    foreign: new Set([...foreign].filter((name) => !lets.has(name))),
    loops: loops.map((loop) => ({ ...loop, fields: [...loop.fields], imageFields: [...loop.imageFields] })),
  };
});

const GENERATED_MEMBER = /^ {2}protected readonly ([\w$]+) = injectStudioRows\('([a-z0-9-]+)'\);\n/gmu;

/** The ids of the data sets the class in `source` holds a member for. */
export const dataSetsOfClass = (/** @type {string} */ source) =>
  [...source.matchAll(/\binjectStudioRows\(\s*['"]([a-z0-9-]+)['"]/gu)].map(([, id]) => /** @type {string} */ (id));

/** `source` without the data set members Studio writes: those name a member, they do not declare that the set exists. */
export const withoutDataMembers = (/** @type {string} */ source) => source.replace(GENERATED_MEMBER, '');

/**
 * The class `body` (from its `{`) with one member per data set of `ids` that the template (`sets`) or the body itself reads and the body does not declare; a generated member nothing reads any more is gone.
 * @param {string} body
 * @param {Set<string>} sets
 * @param {string[]} ids
 */
export function withDataMembersOf(body, sets, ids) {
  const own = body.replace(GENERATED_MEMBER, (line, /** @type {string} */ name, /** @type {string} */ id) =>
    name === dataMemberOf(id) ? '' : line,
  );
  const members = ids
    .filter((id) => sets.has(id) || new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'u').test(own))
    .filter((id) => !new RegExp(`^ {2}(?:[a-z]+ +)*${dataMemberOf(id)}\\b *[=:(!]`, 'mu').test(own))
    .map((id) => `  protected readonly ${dataMemberOf(id)} = injectStudioRows('${id}');\n`);
  if (!members.length) return own === '{\n}\n' ? '{}\n' : own;

  return own.replace(/^\{[ \t]*\n?/u, () => `{\n${members.join('')}`);
}

/**
 * Whether the template `file` reads a data set its class has no member for yet, so Studio is about to write the class.
 * @param {string} file
 */
export function isClassBehind(file) {
  if (!file.endsWith('.html')) return false;
  const source = file.replace(/(?:\.component)?\.html$/u, '.component.ts');
  const product = /^.*\/\.ethlete\/design\/[^/]+(?=\/)/u.exec(file)?.[0];
  if (!product || !existsSync(file) || !existsSync(source)) return false;
  const { sets, foreign } = dataReadsOf(readFileSync(file, 'utf8'), dataSetIdsIn(product, file));
  const text = readFileSync(source, 'utf8');
  const declares = (/** @type {string} */ member) =>
    new RegExp(`^ {2}(?:[a-z]+ +)*${member}\\b *[=:(!]`, 'mu').test(text);
  // The same members `missingSetsIn` and `withDataMembersOf` make Studio write.
  const named = withoutDataMembers(text).split(/[^\w$]+/u);
  const stubbed = /\bextends\b/u.test(text)
    ? []
    : [...foreign].filter(
        (member) =>
          /^[a-z][a-zA-Z0-9]*$/u.test(member) &&
          dataMemberOf(member.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)) === member &&
          !named.includes(member),
      );

  return [...[...sets].map(dataMemberOf), ...stubbed].some((member) => !declares(member));
}
