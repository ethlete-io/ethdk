import {
  Binary,
  BindingType,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  ParsedEventType,
  PropertyRead,
  R3TargetBinder,
  SelectorMatcher,
  ThisReceiver,
  tmplAstVisitAll,
  TmplAstElement,
  TmplAstLetDeclaration,
  TmplAstReference,
  TmplAstVariable,
} from '@angular/compiler';
import { dataMemberOf } from '../src/app/free-section.ts';
import { ownersOf } from './split-members.mjs';
import { isFreeOnTag, isSetting, isValueEnough, readSignals, valueTypeOf } from './split-signals.mjs';

const NOT_NAMES = new Set(['$event', '$any']);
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

const PARAMETERS = [...'abcdefghijklmnopqrstuvwxyz'];

const contentStartOf = ({ element }) => element.startSourceSpan.end.offset;

const isOwnRead = (ast) =>
  ast instanceof PropertyRead && (ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver);

const isAround = (outer, inner) => {
  for (let scope = inner; scope; scope = scope.parent) if (scope === outer) return true;

  return outer === null;
};

const sharedScopeOf = (scopes) => {
  let shared = scopes[0];
  while (!scopes.every((scope) => isAround(shared, scope))) shared = shared.parent;

  return shared;
};

/** Every `@let`, `#ref` and block variable with the scope and view it is declared in, every read or write of a name with its scope, and the scopes that hand `this` on. A scope is a section, or null for the page. */
const readNames = (nodes, sections) => {
  const bound = new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
  const declarations = new Map();
  const uses = [];
  const handing = new Set();
  const written = new Map();
  let scope = null;
  let view = 0;
  let inLet = null;
  let isListener = false;
  let listener = null;
  let elements = [];
  const forms = new Map();
  let parameters = [];

  class NameVisitor extends CombinedRecursiveAstVisitor {
    visitElement(element) {
      const outer = elements;
      elements = [...outer, element];
      this.visitOneElement(element);
      elements = outer;
    }
    visitOneElement(element) {
      const section = sections.find((known) => known.element === element);
      if (!section) return super.visitElement(element);
      this.visitAllTemplateNodes([...element.attributes, ...element.inputs, ...element.outputs]);
      section.parent = scope;
      section.view = view;
      scope = section;
      for (const node of element.references) {
        node.element = element;
        declarations.set(node, { node, name: node.name, scope, view, isBound: false, isHost: true });
      }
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
      const target = bound.getReferenceTarget(reference);
      const isBound = Boolean(target?.inputs?.length);
      reference.element = target instanceof TmplAstElement ? target : null;
      declarations.set(reference, { node: reference, name: reference.name, scope, view, isBound });
    }
    visitVariable(variable) {
      declarations.set(variable, { node: variable, name: variable.name, scope, view });
    }
    visitLetDeclaration(node) {
      inLet = { node, name: node.name, scope, view };
      declarations.set(node, inLet);
      super.visitLetDeclaration(node);
      inLet = null;
    }
    visitBoundAttribute(attribute) {
      const value = attribute.value.ast ?? attribute.value;
      if (attribute.type === BindingType.TwoWay && isOwnRead(value)) forms.set(value, 'read');
      super.visitBoundAttribute(attribute);
    }
    visitBoundEvent(event) {
      isListener = true;
      const target = event.handler.ast ?? event.handler;
      if (event.type === ParsedEventType.TwoWay && isOwnRead(target)) written.set(target, 'two-way');
      listener = { event, elements };
      super.visitBoundEvent(event);
      listener = null;
      isListener = false;
    }
    visitBinary(ast, context) {
      if (Binary.isAssignmentOperation(ast.operation) && isOwnRead(ast.left)) written.set(ast.left, ast.operation);
      super.visitBinary(ast, context);
    }
    visitThisReceiver() {
      handing.add(scope);
    }
    visitArrowFunction(ast, context) {
      const outer = parameters;
      parameters = [...outer, ...ast.parameters.map(({ name }) => name)];
      super.visitArrowFunction(ast, context);
      parameters = outer;
    }
    visitCall(ast, context) {
      const { receiver, args } = ast;
      if (isOwnRead(receiver) && !args.length) forms.set(receiver, 'read');
      else if (receiver instanceof PropertyRead && isOwnRead(receiver.receiver) && args.length === 1)
        forms.set(receiver.receiver, receiver.name);
      super.visitCall(ast, context);
    }
    visitPropertyRead(ast, context) {
      const isOwn = isOwnRead(ast);
      const isParameter = ast.receiver instanceof ImplicitReceiver && parameters.includes(ast.name);
      if (isOwn && !isParameter && !NOT_NAMES.has(ast.name))
        uses.push({
          name: ast.name,
          target: bound.getExpressionTarget(ast),
          scope,
          inLet,
          isListener,
          write: written.get(ast) ?? null,
          form: written.get(ast) ?? forms.get(ast) ?? null,
          listener,
        });

      return isOwn ? undefined : super.visitPropertyRead(ast, context);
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

  // A component takes what it reads as inputs on its tag, so the section around the place reads it.
  for (const use of uses)
    while (use.scope?.isPlace && declarations.get(use.target)?.scope !== use.scope) use.scope = use.scope.parent;

  return { declarations: [...declarations.values()], uses, handing };
};

/** Where each `@let` is evaluated once it stands above all its readers, and which of them have to move to the start of their view for that. */
const letHomesOf = (lets, uses) => {
  const homes = new Map(lets.map((declaration) => [declaration, declaration.scope]));
  const scopeOf = (use) => (use.inLet ? homes.get(use.inLet) : use.scope);
  for (let isStable = false; !isStable;) {
    isStable = true;
    for (const declaration of lets) {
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

/** Why a section cannot do with the member `name` what this read or write of it does, or null. */
const refusalOf = (name, member, { isListener, write }, isTaken) => {
  if (!member) return `the class does not declare ${name}`;
  const { kind, parameters, isWritten } = member;
  if (isTaken(name)) return `${name} is also a name of the template`;
  if (isTaken(`${name}In`)) return `${name}In is already a name`;
  if (kind === 'function') return `${name} is a function with its own this`;
  if (kind === 'open method' || parameters >= PARAMETERS.length) return `${name} takes any number of arguments`;
  if (kind === 'method') return write ? `${name} is a method and is written` : null;
  if (kind === 'signal') return write && write !== 'two-way' ? `${name} is a signal and is replaced` : null;
  if (write && (kind === 'accessor' || (kind === 'unknown' && write === 'two-way')))
    return `${name} is written and is no plain field`;
  const isRead = write !== '=' && write !== 'two-way';

  return isListener && isRead && (kind === 'accessor' || isWritten)
    ? `a listener reads ${name}, which the class can set just before`
    : null;
};

const argumentOf = (name, { kind, parameters }) => {
  if (kind !== 'method') return name;
  const names = PARAMETERS.filter((parameter) => parameter !== name)
    .slice(0, parameters)
    .join(', ');

  return `(${names}) => ${name}(${names})`;
};

/** The type of the element a `#ref` names, or null where it names a component, a directive or no element. */
const elementTypeOf = (node) => {
  if (!(node instanceof TmplAstReference) || node.value) return null;
  const { element } = node;
  const isPlain = element && !element.name.includes('-') && !element.attributes.some(({ name }) => /^et-/u.test(name));

  return isPlain && !element.name.startsWith(':') ? `HTMLElementTagNameMap['${element.name}']` : null;
};

const chainOf = (from, to) => {
  const chain = [from];
  while (chain.at(-1) !== to) chain.push(chain.at(-1).parent);

  return chain;
};

/**
 * Connects the `@let`, `#ref` and block variable names that one section of a cut page reads from another. `sections` are the cut
 * sections (`{ id, element, isPlace }`), in order; one that `isPlace` only marks where a component goes. Returns the `edits` of the page's text (`{ scope, from, to, text }`, `scope`
 * null for the page), and per section its `attributes`, the `members` of its class, the inputs that `mayBeUndefined` and the names it still reads
 * without a connection (`crossing`). A section in `uncut` (with the reason) has to stay as markup: the page would show another value.
 * With `page`, what `readClass` says of its class, a section also takes the members it reads, under their own names (a signal as its value, see `isValueEnough`),
 * except the member of a data set of `sets` the page does not declare itself (the one Studio writes does not count).
 * A member of `page.own` (see `movableMembersOf`) that one section alone uses goes into its class: `moved` names those.
 */
export function connectNames(nodes, html, sections, page = null, sets = []) {
  const { declarations, uses, handing } = readNames(nodes, sections);
  const lets = declarations.filter(({ node }) => node instanceof TmplAstLetDeclaration);
  const refs = declarations.filter(({ node }) => node instanceof TmplAstReference);
  const variables = declarations.filter(({ node }) => node instanceof TmplAstVariable);
  const { homes, moved, scopeOf } = letHomesOf(lets, uses);
  const wires = new Map(
    sections.map((section) => [
      section,
      { attributes: [], members: [], crossing: new Set(), mayBeUndefined: new Set() },
    ]),
  );
  const uncut = new Map();
  const refuse = (scope, reason) => {
    for (let up = scope; up; up = up.parent) if (!uncut.has(up)) uncut.set(up, reason);
  };
  const own = new Map();
  for (const use of uses) {
    if (declarations.some(({ node }) => node === use.target)) continue;
    // The class of a cut component gets the member of a data set itself.
    const isOwnRows = (page?.members.get(use.name)?.kind ?? 'rows') === 'rows';
    if (page && isOwnRows && sets.some((id) => dataMemberOf(id) === use.name)) continue;
    if (page) own.set(use.name, [...(own.get(use.name) ?? []), { ...use, scope: scopeOf(use) }]);
    else for (let scope = scopeOf(use); scope; scope = scope.parent) wires.get(scope).crossing.add(use.name);
  }
  const isTaken = (name) => declarations.some((declaration) => declaration.name === name);
  // A section inside a block is made anew each time the block shows, and what it holds would start again.
  const lastingOf = (scope) => {
    let lasting = scope;
    while (lasting?.view) lasting = lasting.parent;

    return lasting;
  };
  const isHanding = handing.size > 0 || Boolean(page?.queries.length);
  const owners =
    page?.own && !isHanding
      ? ownersOf(
          page.own,
          (name) => (isTaken(name) ? [null] : (own.get(name) ?? []).map((use) => use.scope)),
          (scopes) => lastingOf(sharedScopeOf(scopes)),
        )
      : new Map();
  for (const name of page?.own?.movable.keys() ?? [])
    if (owners.has(name)) wires.get(owners.get(name)).members.push(page.own.movable.get(name).text);
  const signals = page ? readSignals(page.source) : null;
  for (const [name, all] of own) {
    const member = page.members.get(name);
    const isNameTaken = (known) => isTaken(known) || (known !== name && (page.members.has(known) || own.has(known)));
    const taking = new Map();
    const owner = owners.get(name) ?? null;
    for (const read of all) {
      if (read.scope === owner) continue;
      const reason = read.scope ? refusalOf(name, member, read, isNameTaken) : null;
      if (reason) refuse(read.scope, reason);
      for (let up = read.scope; up !== owner; up = up.parent)
        taking.set(up, taking.get(up) || (Boolean(read.write) && member?.kind !== 'signal'));
    }
    if (!member || !taking.size) continue;
    const valueType = valueTypeOf(page.typeOf?.(name));
    const isValue =
      isValueEnough(name, member, signals, own, owner) &&
      (valueType !== null || !all.some(isSetting)) &&
      [...taking.keys()].every(({ element }) => isFreeOnTag(name, element));
    if (isValue) {
      const setting = new Set(
        all.filter(isSetting).flatMap(({ scope }) => (scope === owner ? [] : chainOf(scope, owner).slice(0, -1))),
      );
      for (const scope of taking.keys()) {
        const { attributes, members } = wires.get(scope);
        const isSet = setting.has(scope);
        attributes.push(isSet ? `[(${name})]="${name}"` : `[${name}]="${name}()"`);
        members.push(`${name} = ${isSet ? 'model' : 'input'}.required<${valueType ?? 'unknown'}>();`);
      }
      continue;
    }
    for (const [scope, isWriting] of taking) {
      const { attributes, members } = wires.get(scope);
      attributes.push(isWriting ? `[(${name}In)]="${name}"` : `[${name}In]="${argumentOf(name, member)}"`);
      members.push(
        `${name}In = ${isWriting ? 'model' : 'input'}.required<${page.typeOf?.(name) ?? 'unknown'}>();`,
        `get ${name}() { return this.${name}In(); }`,
      );
      if (isWriting) members.push(`set ${name}(value) { this.${name}In.set(value); }`);
    }
  }
  if (page) for (const scope of handing) refuse(scope, 'the template hands on this');
  for (const query of page?.queries ?? [])
    for (const { node, scope } of query === null ? sections.map((section) => ({ scope: section })) : refs)
      if (query === null || node.name === query) refuse(scope, `the class looks for ${query ?? 'a component'} in it`);

  // A section is drawn after the page around it, so what a binding sets on its element comes too late for a binding outside.
  for (const { node, scope, isBound } of refs) {
    const shown = uses.filter(({ target, isListener }) => isBound && target === node && !isListener).map(scopeOf);
    for (const giver of chainOf(scope, sharedScopeOf([scope, ...shown])).slice(0, -1))
      if (!uncut.has(giver)) uncut.set(giver, `another section shows what a binding sets on ${node.name}`);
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
  for (const declaration of [...lets, ...refs, ...variables]) {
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
      if (declaration.isHost && !index) {
        members.push(`${name}Host = inject(ElementRef).nativeElement;`, `${name} = () => this.${name}Host;`);
        if (reading.has(chain[index + 1])) headOf(chain[index + 1], view, `@let ${name} = ${element}.${name}();`);
        continue;
      }
      const query = index ? `${elementNameOf(chain[index - 1])}Query` : `${name}Query`;
      const own = index ? null : elementTypeOf(node);
      const line = `${query} = viewChild<${own ? `ElementRef<${own}>` : 'any'}>('${query.slice(0, -'Query'.length)}');`;
      if (!members.includes(line)) members.push(line);
      members.push(
        own
          ? `${name} = computed(() => this.${query}()?.nativeElement);`
          : `${name} = computed(() => ${index ? `this.${query}()?.${name}()` : `this.${query}()?.nativeElement ?? this.${query}()`});`,
      );
      if (reading.has(chain[index + 1])) headOf(chain[index + 1], view, `@let ${name} = ${element}.${name}();`);
    }
    if (declaration.isHost && reading.has(home)) headOf(home, 0, `@let ${name} = ${name}Host;`);
    for (const scope of reading) {
      if (chain.includes(scope)) continue;
      const { attributes, members, mayBeUndefined } = wires.get(scope);
      attributes.push(`[${name}In]="${name}"`);
      const type = elementTypeOf(node);
      const isThere = declaration.isHost && chain.length === 2;
      // The element can stand in a section that another page leaves out.
      members.push(`${name}In = ${type && !isThere ? 'input' : 'input.required'}<${type ?? 'unknown'}>();`);
      if (type && !isThere) mayBeUndefined.add(`${name}In`);
      headOf(scope, 0, `@let ${name} = ${name}In();`);
    }
  }

  // The tag stays on the page with the component of its section on it, so its `#ref` would name that component.
  const edits = refs
    .filter(({ isHost }) => isHost)
    .map(({ node: { sourceSpan }, scope }) => ({
      scope: scope.parent,
      from: sourceSpan.start.offset,
      to: sourceSpan.end.offset,
      text: '',
    }));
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
    uncut,
    moved: [...owners.keys()],
    wires: sections.map((section) => {
      const { attributes, members, crossing, mayBeUndefined } = wires.get(section);

      return { attributes, members, crossing: [...crossing], mayBeUndefined };
    }),
  };
}
