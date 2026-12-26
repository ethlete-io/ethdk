import {
  Call,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  parseTemplate,
  PropertyRead,
  R3TargetBinder,
  SelectorMatcher,
  ThisReceiver,
  tmplAstVisitAll,
  TmplAstRecursiveVisitor,
} from '@angular/compiler';
import { parse } from 'postcss';
import ts from 'typescript';
import { bindsOwnClass, hostClassEntryOf, hostClassesOf } from './host-class.mjs';
import { classOf as classOfFile } from './split-class.mjs';

const TEMPLATE_GLOBALS = new Set(['$event', '$any']);
const INPUT_KINDS = new Set(['input', 'model']);
const QUERY_KINDS = new Set(['viewChild', 'contentChild']);
/** The attributes that name the id of another element. */
export const ID_ATTRIBUTES = new Set([
  'for',
  'form',
  'list',
  'headers',
  'popovertarget',
  'commandfor',
  'aria-activedescendant',
  'aria-controls',
  'aria-describedby',
  'aria-details',
  'aria-errormessage',
  'aria-flowto',
  'aria-labelledby',
  'aria-owns',
]);
const URL_ID = /url\(\s*["']?#([^"')\s]+)/gu;
const CSS_ID = /#((?:\\.|[\w-]|[^\p{ASCII}])+)/gu;

/** The template nodes of `html`, without white space between them. */
export const nodesOf = (html) => parseTemplate(html, 'section.html', { preserveWhitespaces: false }).nodes;

/** Calls `visit` with every element under `nodes`, at any depth. */
export const visitElements = (nodes, visit) =>
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        visit(element);
        super.visitElement(element);
      }
    })(),
    nodes,
  );

/** The class `className` of `source`, else the one its template belongs to, else null. */
export const classOf = (source, className) =>
  classOfFile(ts.createSourceFile('section.ts', source, ts.ScriptTarget.Latest, true), className) ?? null;

const nameTextOf = (name) =>
  name && (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) ? name.text : null;

const optionOf = (call, name) => {
  const options = call.arguments.find(ts.isObjectLiteralExpression);
  const property = options?.properties.find((one) => nameTextOf(one.name) === name);

  return property && ts.isPropertyAssignment(property) ? property.initializer : null;
};

/** The signal function an initialiser calls (`input(…)`, `input.required(…)`, `viewChild(…)` and so on) as `{ kind, required, call }`, else null. */
const signalOf = (initializer) => {
  if (!initializer || !ts.isCallExpression(initializer)) return null;
  const { expression } = initializer;
  const required = ts.isPropertyAccessExpression(expression) && expression.name.text === 'required';
  const callee = required ? expression.expression : expression;

  return ts.isIdentifier(callee) ? { kind: callee.text, required, call: initializer } : null;
};

/** The members of a class by name, a signal member with its `kind`, `binding` and `call`. */
export const membersOf = (declaration) => {
  const members = new Map();
  for (const member of declaration?.members ?? []) {
    if (ts.isConstructorDeclaration(member)) {
      for (const parameter of member.parameters) {
        if (ts.isParameterPropertyDeclaration(parameter, member)) members.set(nameTextOf(parameter.name), {});
      }
      continue;
    }
    const name = nameTextOf(member.name);
    const isStatic = ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Static;
    if (!name || isStatic || ts.isPrivateIdentifier(member.name)) continue;
    const signal = ts.isPropertyDeclaration(member) ? signalOf(member.initializer) : null;
    const alias = signal ? optionOf(signal.call, 'alias') : null;
    members.set(name, {
      ...signal,
      binding: alias && ts.isStringLiteral(alias) ? alias.text : name,
      node: member,
    });
  }

  return members;
};

const bindingsOf = (members, isKind) =>
  new Map([...members].flatMap(([name, member]) => (isKind(member) ? [[member.binding, { ...member, name }]] : [])));

/** The inputs of a class (`membersOf`) by the name a template binds. */
export const inputsOf = (members) => bindingsOf(members, ({ kind }) => INPUT_KINDS.has(kind));

const outputsOf = (members) => bindingsOf(members, ({ kind }) => kind === 'output');

/** The names a declaration's initialiser needs beyond its own signal function: such a declaration cannot move to another file. */
const outsideNamesOf = ({ call, kind }) => {
  const names = new Set();
  const visit = (node) => {
    if (ts.isTypeNode(node)) return;
    if (node.kind === ts.SyntaxKind.ThisKeyword) names.add('this');
    if (ts.isIdentifier(node) && node.text !== kind && node.text !== 'undefined') {
      const { parent } = node;
      const isKey =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        ts.isParameter(parent);
      const isParameter = Boolean(
        ts.findAncestor(
          node,
          (one) => ts.isArrowFunction(one) && one.parameters.some(({ name }) => nameTextOf(name) === node.text),
        ),
      );
      if (!isKey && !isParameter) names.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(call);

  return [...names];
};

const unwrapped = (node) => {
  let inner = node;
  while (ts.isParenthesizedExpression(inner) || ts.isNonNullExpression(inner) || ts.isAsExpression(inner)) {
    inner = inner.expression;
  }

  return inner;
};

/** The members the page class reads from the instances its `queries` (member names) return. */
const classReadsOf = (declaration, queries) => {
  const reads = new Set();
  const isInstance = (node, locals) => {
    const inner = unwrapped(node);
    if (ts.isIdentifier(inner)) return locals.has(inner.text);

    return (
      ts.isCallExpression(inner) &&
      ts.isPropertyAccessExpression(inner.expression) &&
      inner.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
      queries.has(inner.expression.name.text)
    );
  };
  for (const member of declaration?.members ?? []) {
    const locals = new Set();
    const visit = (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer && isInstance(node.initializer, locals)) {
        if (ts.isIdentifier(node.name)) locals.add(node.name.text);
        else if (ts.isObjectBindingPattern(node.name)) {
          for (const { propertyName, name } of node.name.elements) reads.add(nameTextOf(propertyName ?? name));
        }
      }
      if (ts.isPropertyAccessExpression(node) && isInstance(node.expression, locals)) reads.add(node.name.text);
      ts.forEachChild(node, visit);
    };
    visit(member);
  }

  return reads;
};

/** True when `ast` reads a bare name: a member of the class or a name of the template. */
export const isOwnRead = (ast) =>
  ast instanceof PropertyRead && (ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver);

/** Calls `visit` with every property read of every expression under `nodes`. */
export const visitReads = (nodes, visit) => {
  const reader = new (class extends CombinedRecursiveAstVisitor {
    visitPropertyRead(ast, context) {
      visit(ast);

      return super.visitPropertyRead(ast, context);
    }
    visitSafePropertyRead(ast, context) {
      visit(ast);

      return super.visitSafePropertyRead(ast, context);
    }
  })();
  tmplAstVisitAll(reader, nodes);
};

/** The template `nodes` with the declaration each name in them stands for. */
export const boundOf = (nodes) => new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });

const templateReadsOf = (nodes, element, queries) => {
  const bound = boundOf(nodes);
  const reads = new Set();
  visitReads(nodes, (ast) => {
    const { receiver } = ast;
    const isReference = isOwnRead(receiver) && element.references.includes(bound.getExpressionTarget(receiver));
    const isQuery = receiver instanceof Call && isOwnRead(receiver.receiver) && queries.has(receiver.receiver.name);
    if (isReference || isQuery) reads.add(ast.name);
  });

  return reads;
};

const unknownNamesOf = (html, members) => {
  const nodes = nodesOf(html);
  const bound = boundOf(nodes);
  const unknown = new Set();
  visitReads(nodes, (ast) => {
    if (!isOwnRead(ast) || TEMPLATE_GLOBALS.has(ast.name) || members.has(ast.name)) return;
    if (!bound.getExpressionTarget(ast)) unknown.add(ast.name);
  });

  return [...unknown];
};

const idsIn = (htmls) => {
  const ids = new Set();
  const used = new Set();
  let bindsId = false;
  for (const html of htmls) {
    visitElements(nodesOf(html), ({ attributes, inputs }) => {
      if (inputs.some(({ name }) => name === 'id')) bindsId = true;
      for (const { name, value } of attributes) {
        if (name === 'id') ids.add(value.trim());
        if (ID_ATTRIBUTES.has(name)) for (const id of value.split(/\s+/u)) used.add(id);
        if (/(?:^|:)href$/u.test(name) && value.startsWith('#')) used.add(value.slice(1));
        for (const [, id] of value.matchAll(URL_ID)) used.add(id);
      }
    });
  }

  return { ids, used, bindsId };
};

const idsInCss = (sources) => {
  const used = new Set();
  for (const css of sources) {
    const root = parse(css);
    root.walkRules(({ selector }) => {
      for (const [, id] of selector.matchAll(CSS_ID)) used.add(id.replaceAll('\\', ''));
    });
    root.walkDecls(({ value }) => {
      for (const [, id] of value.matchAll(URL_ID)) used.add(id);
    });
  }

  return used;
};

const sectionElementIn = (nodes, id) => {
  let found = null;
  visitElements(nodes, (element) => {
    if (element.attributes.some(({ name, value }) => name === 'data-section' && value.trim() === id)) found ??= element;
  });

  return found;
};

/** The element of a page template with the static `data-section` `id`, else null. */
export const sectionElementOf = (html, id) => sectionElementIn(nodesOf(html), id);

const placesIn = (nodes, attribute) => {
  const found = [];
  visitElements(nodes, (element) => {
    if (element.attributes.some(({ name }) => name === attribute)) found.push(element);
  });

  return found;
};

/** How many elements of a template have the static `attribute`. */
export const placeCountOf = (html, attribute) => placesIn(nodesOf(html), attribute).length;

/** The class text `source` with `declarations` as its first members. */
export const withDeclarationsOf = (source, className, declarations) => {
  const at = classOf(source, className).members.pos;

  return `${source.slice(0, at)}${declarations.map((text) => `\n  ${text}`).join('')}${source.slice(at)}`;
};

const namesIn = (expression) =>
  [...expression.replace(/'[^']*'|"[^"]*"/gu, "''").matchAll(/[A-Za-z_$][\w$]*/gu)].map(([name]) => name);

/** The source of a component round as Studio headed it, with the host class of the component in `current` when the round brings none. An input that the class reads comes along; a class that reads another member the round lacks stays out. */
export const withCarriedLookOf = (source, className, current) => {
  const look = hostClassesOf(current.source).filter(({ text }) => text !== null);
  if (!look.length || hostClassesOf(source).length) return source;
  const declared = classOf(source, className);
  if (!declared || bindsOwnClass(declared)) return source;
  const own = membersOf(declared);
  const members = membersOf(classOf(current.source, current.className));
  const inputs = new Set([...inputsOf(members).values()].map(({ name }) => name));
  const canMove = (name) => inputs.has(name) && !outsideNamesOf(members.get(name)).length;
  const carried = look
    .map((one) => ({
      ...one,
      missing: one.isBound ? namesIn(one.text).filter((name) => members.has(name) && !own.has(name)) : [],
    }))
    .filter(({ missing }) => missing.every(canMove));
  if (!carried.length) return source;
  const missing = [...new Set(carried.flatMap((one) => one.missing))];
  const headed = source.replace(
    `  host: { 'data-studio-class': '${className}' },`,
    () => `  host: { 'data-studio-class': '${className}', ${carried.map(hostClassEntryOf).join(', ')} },`,
  );

  return missing.length
    ? withDeclarationsOf(
        headed,
        className,
        missing.map((name) => members.get(name).node.getText().replace(/;?$/u, ';')),
      )
    : headed;
};

/** The names of the members of the class `current` that take what the template `html` passes in at the place `sectionId`, or `index` of `attribute`. */
export function passedMembersOf({ html, sectionId, attribute, index = 0, current }) {
  const nodes = nodesOf(html);
  const element = attribute ? placesIn(nodes, attribute)[index] : sectionElementIn(nodes, sectionId);
  const inputs = inputsOf(membersOf(classOf(current.source, current.className)));

  return [...(element?.inputs ?? []), ...(element?.attributes ?? [])]
    .filter(({ name }) => inputs.has(name))
    .map(({ name }) => inputs.get(name).name);
}

/** Checks an alternative against one place in the page, the section `sectionId` or the use `index` of the tag attribute `attribute`: what the page passes in, what the page and the other Bausteine read from it, and the names its template uses. `page` is `{ html, source, className }`, with `before`, its html with the markup of a replaced plain section still in it; `current` the replaced Baustein `{ source, className, htmls }` (its template and those it places; without `className` for a plain section, null for a new one), `alternative` `{ id, html, source, className, htmls }`, `others` the `{ htmls, css }` around the section. `errors` holds one line per broken name; `declarations` the inputs the page binds that the alternative's class lacks, copied from the current class. */
export function sectionContractOf({ page, sectionId, attribute, index = 0, current, alternative, others }) {
  const errors = [];
  const declarations = [];
  const classFile = `${alternative.id}.component.ts`;
  const members = membersOf(classOf(alternative.source, alternative.className));
  const inputs = inputsOf(members);
  const passed = new Set();
  const pageNodes = current ? nodesOf(page.html) : [];
  const element = attribute ? placesIn(pageNodes, attribute)[index] : sectionElementIn(pageNodes, sectionId);

  if (element) {
    const currentMembers = membersOf(classOf(current.source, current.className));
    const currentInputs = inputsOf(currentMembers);
    for (const { name } of [...element.inputs, ...element.attributes]) {
      passed.add(name);
      const declared = currentInputs.get(name);
      if (!declared || inputs.has(name)) continue;
      const outside = outsideNamesOf(declared);
      if (members.has(declared.name)) {
        errors.push(`${classFile}: die Seite übergibt "${name}", dort ist "${declared.name}" aber kein input()`);
      } else if (outside.length) {
        errors.push(`${classFile}: die Seite übergibt "${name}", der Klasse fehlt dieser input()`);
      } else {
        declarations.push(declared.node.getText().replace(/;?$/u, ';'));
        members.set(declared.name, declared);
      }
    }
    const outputs = outputsOf(members);
    const currentOutputs = outputsOf(currentMembers);
    for (const { name } of element.outputs) {
      if (currentOutputs.has(name) && !outputs.has(name)) {
        errors.push(`${classFile}: die Seite hört auf "${name}", der Klasse fehlt dieser output()`);
      }
    }

    const pageClass = classOf(page.source, page.className);
    const references = new Set(element.references.map(({ name }) => name));
    const queries = new Set(
      [...membersOf(pageClass)].flatMap(([name, { kind, call }]) => {
        if (!QUERY_KINDS.has(kind)) return [];
        const [target] = call.arguments;
        const read = optionOf(call, 'read');
        const isTarget =
          (ts.isStringLiteral(target) && references.has(target.text)) ||
          (ts.isIdentifier(target) && target.text === current.className);

        return isTarget && (!read || read.getText() === current.className) ? [name] : [];
      }),
    );
    const reads = new Set([...templateReadsOf(pageNodes, element, queries), ...classReadsOf(pageClass, queries)]);
    for (const name of reads) {
      if (!members.has(name) && (currentMembers.has(name) || !current.className)) {
        errors.push(`${classFile}: die Seite liest "${name}" von diesem Abschnitt, der Klasse fehlt es`);
      }
    }

    if (page.before !== undefined) {
      const pageMembers = membersOf(pageClass);
      const unknown = unknownNamesOf(page.before, pageMembers);
      for (const name of unknownNamesOf(page.html, pageMembers)) {
        if (!unknown.includes(name)) {
          errors.push(`${alternative.id}.html: ein anderer Teil der Seite liest "${name}" aus diesem Abschnitt`);
        }
      }
    }

    const before = idsIn(current.htmls);
    const now = idsIn(alternative.htmls);
    const around = idsIn(others.htmls);
    const used = new Set([...around.used, ...idsInCss(others.css)]);
    for (const id of before.ids) {
      if (used.has(id) && !now.ids.has(id) && !around.ids.has(id) && !now.bindsId) {
        errors.push(`${alternative.id}.html: ein anderer Teil der Seite braucht id="${id}", hier fehlt sie`);
      }
    }
  }

  for (const [name, { required }] of inputs) {
    if (required && !passed.has(name)) {
      errors.push(`${classFile}: "${name}" ist ein input.required(), die Seite übergibt es nicht`);
    }
  }
  for (const name of unknownNamesOf(alternative.html, members)) {
    errors.push(`${alternative.id}.html: "${name}" gibt es weder in der Klasse noch in der Vorlage`);
  }

  return { errors, declarations };
}
