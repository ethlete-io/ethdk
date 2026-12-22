import {
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  PropertyRead,
  R3TargetBinder,
  SafePropertyRead,
  SelectorMatcher,
  ThisReceiver,
  tmplAstVisitAll,
  TmplAstLetDeclaration,
  TmplAstReference,
} from '@angular/compiler';

const NOT_NAMES = new Set(['$event', '$any']);
// These calls change nothing a binding can read, so no other section has to be drawn again after them.
const QUIET_CALLS = new Set([
  'focus',
  'blur',
  'select',
  'click',
  'scrollIntoView',
  'scrollTo',
  'scrollBy',
  'showPicker',
]);
const VIEW_VISITS = [
  'visitIfBlockBranch',
  'visitForLoopBlock',
  'visitForLoopBlockEmpty',
  'visitSwitchBlockCaseGroup',
  'visitDeferredBlock',
  'visitDeferredBlockPlaceholder',
  'visitDeferredBlockLoading',
  'visitDeferredBlockError',
];

const contentStartOf = ({ element }) => element.startSourceSpan.end.offset;

const isAround = (outer, inner) => {
  for (let scope = inner; scope; scope = scope.parent) if (scope === outer) return true;

  return outer === null;
};

const sharedScopeOf = (scopes) => {
  let shared = scopes[0];
  while (!scopes.every((scope) => isAround(shared, scope))) shared = shared.parent;

  return shared;
};

/** Every `@let` and `#ref` with the scope and view it is declared in, and every read of a name with its scope. A scope is a section, or null for the page. */
const readNames = (nodes, sections) => {
  const bound = new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
  const declarations = new Map();
  const uses = [];
  const kinds = new Map();
  let scope = null;
  let view = 0;
  let inLet = null;
  let isListener = false;
  let parameters = [];

  class NameVisitor extends CombinedRecursiveAstVisitor {
    visitElement(element) {
      const section = sections.find((known) => known.element === element);
      if (!section) return super.visitElement(element);
      this.visitAllTemplateNodes([...element.attributes, ...element.inputs, ...element.outputs, ...element.references]);
      section.parent = scope;
      scope = section;
      this.visitAllTemplateNodes(element.children);
      scope = section.parent;
    }
    visitTemplate(template) {
      const outer = view;
      const host = template.tagName === 'ng-template' ? template : (template.children[0] ?? template);
      view = host.startSourceSpan.end.offset;
      super.visitTemplate(template);
      view = outer;
    }
    visitReference(reference) {
      declarations.set(reference, { node: reference, name: reference.name, scope, view });
    }
    visitLetDeclaration(node) {
      inLet = { node, name: node.name, scope, view };
      declarations.set(node, inLet);
      super.visitLetDeclaration(node);
      inLet = null;
    }
    visitBoundEvent(event) {
      isListener = true;
      super.visitBoundEvent(event);
      isListener = false;
    }
    visitArrowFunction(ast, context) {
      const outer = parameters;
      parameters = [...outer, ...ast.parameters.map(({ name }) => name)];
      super.visitArrowFunction(ast, context);
      parameters = outer;
    }
    visitCall(ast, context) {
      const { receiver } = ast;
      const isMember = receiver instanceof PropertyRead || receiver instanceof SafePropertyRead;
      if (isListener && isMember && QUIET_CALLS.has(receiver.name)) kinds.set(receiver.receiver, 'quiet');

      return super.visitCall(ast, context);
    }
    visitSafePropertyRead(ast, context) {
      if (!isListener) kinds.set(ast.receiver, 'read');

      return super.visitSafePropertyRead(ast, context);
    }
    visitPropertyRead(ast, context) {
      if (!isListener) kinds.set(ast.receiver, 'read');
      const isOwn = ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver;
      const isParameter = ast.receiver instanceof ImplicitReceiver && parameters.includes(ast.name);
      if (isOwn && !isParameter && !NOT_NAMES.has(ast.name))
        uses.push({
          name: ast.name,
          target: bound.getExpressionTarget(ast),
          scope,
          inLet,
          kind: kinds.get(ast) ?? 'touch',
        });

      return super.visitPropertyRead(ast, context);
    }
  }
  for (const visit of VIEW_VISITS)
    NameVisitor.prototype[visit] = function (block) {
      const outer = view;
      view = block.startSourceSpan.end.offset;
      CombinedRecursiveAstVisitor.prototype[visit].call(this, block);
      view = outer;
    };
  tmplAstVisitAll(new NameVisitor(), nodes);

  return { declarations: [...declarations.values()], uses };
};

/** Where each `@let` is evaluated once it stands above all its readers, and which of them have to move to the start of their view for that. */
const letHomesOf = (lets, uses, blocked) => {
  const homes = new Map(lets.map((declaration) => [declaration, declaration.scope]));
  const scopeOf = (use) => (use.inLet ? homes.get(use.inLet) : use.scope);
  for (let isStable = false; !isStable;) {
    isStable = true;
    for (const declaration of lets) {
      if (blocked.has(declaration)) continue;
      const own = uses.filter(({ target }) => target === declaration.node).map(scopeOf);
      const home = sharedScopeOf([homes.get(declaration), ...own]);
      if (home === homes.get(declaration)) continue;
      homes.set(declaration, home);
      isStable = false;
    }
  }
  const moved = new Set(lets.filter((declaration) => homes.get(declaration) !== declaration.scope));
  // A Set also visits what is added while it is walked.
  for (const declaration of moved)
    for (const { target, inLet } of uses) {
      const read = inLet === declaration && lets.find(({ node }) => node === target);
      if (read && read.view === declaration.view) moved.add(read);
    }

  return { homes, moved, scopeOf };
};

const chainOf = (from, to) => {
  const chain = [from];
  while (chain.at(-1) !== to) chain.push(chain.at(-1).parent);

  return chain;
};

/**
 * Connects the `@let` and `#ref` names that one section of a cut page reads from another. `sections` are the cut
 * sections (`{ id, element }`), in order. Returns the `edits` of the page's text (`{ scope, from, to, text }`, `scope`
 * null for the page), and per section its `attributes`, the `members` of its class and the names it still reads or
 * gives without a connection (`crossing`).
 */
export function connectNames(nodes, html, sections) {
  const { declarations, uses } = readNames(nodes, sections);
  const lets = declarations.filter(({ node }) => node instanceof TmplAstLetDeclaration);
  const refs = declarations.filter(({ node }) => node instanceof TmplAstReference);
  const blocked = new Set();
  let plan;
  for (let size = -1; size !== blocked.size;) {
    size = blocked.size;
    plan = letHomesOf(lets, uses, blocked);
    for (const declaration of refs) {
      const own = uses.filter(({ target }) => target === declaration.node);
      const chain = chainOf(declaration.scope, sharedScopeOf([declaration.scope, ...own.map(plan.scopeOf)]));
      // Bausteine are OnPush and the element stays the same object: one that shows a value of it is not drawn again
      // when the value changes elsewhere, only the sections around the element are.
      const isStale = own.some((use) => {
        const scope = plan.scopeOf(use);

        return scope !== declaration.scope && use.kind !== 'quiet' && !(use.kind === 'read' && chain.includes(scope));
      });
      if (isStale) blocked.add(declaration);
    }
    for (const declaration of plan.moved)
      if (uses.some(({ inLet, target }) => inLet === declaration && [...blocked].some(({ node }) => node === target)))
        blocked.add(declaration);
  }

  const { homes, moved, scopeOf } = plan;
  const wires = new Map(sections.map((section) => [section, { attributes: [], members: [], crossing: new Set() }]));
  const isInside = ({ element }, span) =>
    span.start.offset >= element.startSourceSpan.end.offset && span.end.offset <= element.endSourceSpan.start.offset;
  for (const use of uses) {
    const declaration = declarations.find(({ node }) => node === use.target);
    if (declaration && !blocked.has(declaration)) continue;
    for (let scope = scopeOf(use); scope; scope = scope.parent)
      if (!use.target || !isInside(scope, use.target.sourceSpan)) wires.get(scope).crossing.add(use.name);
    if (declaration?.scope && !isAround(declaration.scope, scopeOf(use)))
      wires.get(declaration.scope).crossing.add(use.name);
  }

  const heads = [];
  const headOf = (scope, view, text, node) =>
    heads.push({ scope, at: Math.max(view, scope ? contentStartOf(scope) : 0), text, node });
  const elementNameOf = ({ id }) => {
    let name = `${id.replace(/-([a-z])/gu, (_, letter) => letter.toUpperCase()).replaceAll('-', '_')}Element`;
    if (/^\d/u.test(name)) name = `_${name}`;
    while (html.includes(name)) name += '_';

    return name;
  };
  for (const declaration of [...lets, ...refs]) {
    if (blocked.has(declaration)) continue;
    const { name, node, view } = declaration;
    const home = homes.has(declaration) ? homes.get(declaration) : declaration.scope;
    const readers = uses.filter(({ target }) => target === node).map(scopeOf);
    const chain = chainOf(home, sharedScopeOf([home, ...readers]));
    const reading = new Set();
    for (const reader of readers)
      for (let scope = reader; !reading.has(scope); scope = scope.parent) {
        reading.add(scope);
        if (chain.includes(scope)) break;
      }
    for (const [index, provider] of chain.slice(0, -1).entries()) {
      const element = elementNameOf(provider);
      const { attributes, members } = wires.get(provider);
      if (!attributes.includes(`#${element}`)) attributes.push(`#${element}`);
      const query = index ? `${elementNameOf(chain[index - 1])}Query` : `${name}Query`;
      const line = `${query} = viewChild<any>('${query.slice(0, -'Query'.length)}');`;
      if (!members.includes(line)) members.push(line);
      members.push(
        `${name} = computed(() => ${index ? `this.${query}()?.${name}()` : `this.${query}()?.nativeElement ?? this.${query}()`});`,
      );
      if (reading.has(chain[index + 1])) headOf(chain[index + 1], view, `@let ${name} = ${element}.${name}();`);
    }
    for (const scope of reading) {
      if (chain.includes(scope)) continue;
      const { attributes, members } = wires.get(scope);
      attributes.push(`[${name}In]="${name}"`);
      members.push(`${name}In = input<any>();`);
      headOf(scope, 0, `@let ${name} = ${name}In();`);
    }
  }

  const edits = [];
  for (const declaration of moved) {
    const { start, end } = declaration.node.sourceSpan;
    const text = html.slice(start.offset, end.offset);
    edits.push({ scope: declaration.scope, from: start.offset, to: end.offset, text: '' });
    headOf(homes.get(declaration), declaration.view, text, declaration.node);
  }
  const orderOf = ({ node }) => node?.sourceSpan.start.offset ?? -1;
  for (const { scope, at, text } of heads.sort((a, b) => a.at - b.at || orderOf(a) - orderOf(b)))
    edits.push({ scope, from: at, to: at, text: /\s/u.test(html[at] ?? '') ? `\n${text}` : text });

  return {
    edits,
    wires: sections.map((section) => {
      const { attributes, members, crossing } = wires.get(section);

      return { attributes, members, crossing: [...crossing] };
    }),
  };
}
