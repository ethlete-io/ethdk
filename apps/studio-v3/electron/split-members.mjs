import ts from 'typescript';
import { classOf, readClass } from './split-class.mjs';

const STATE = new Set(['signal', 'computed', 'linkedSignal']);
const GLOBALS = new Set(
  'Array Boolean Date Intl JSON Map Math Number Object RegExp Set String isNaN parseFloat parseInt undefined'.split(
    ' ',
  ),
);

const isThis = (node) => node.kind === ts.SyntaxKind.ThisKeyword;

/** The names a member takes from its file or the browser, types included; what it declares itself and the keys of objects do not count. */
const outerNamesOf = (member) => {
  const own = new Set();
  const names = new Set();
  const visit = (node) => {
    if (
      (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) &&
      ts.isIdentifier(node.name)
    )
      own.add(node.name.text);
    if (ts.isIdentifier(node)) {
      const { parent } = node;
      const isKey =
        ((ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) &&
          parent.name === node) ||
        (ts.isBindingElement(parent) && parent.propertyName === node) ||
        parent === member;
      if (!isKey) names.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(member);

  return [...names].filter((name) => !own.has(name));
};

const readsOf = (node) => {
  const reads = new Set();
  const visit = (child) => {
    if (ts.isPropertyAccessExpression(child) && isThis(child.expression)) reads.add(child.name.text);
    ts.forEachChild(child, visit);
  };
  visit(node);

  return reads;
};

const TYPE_NAMES = new Set(['Record', 'Partial', 'Readonly', 'ReadonlyArray', 'Pick', 'Omit', 'Event']);

/**
 * The members of the page's class that a section can hold instead: `movable` with the text of each by its name, its comment
 * included, and `reads`, what every member (`null` for the constructor and the like) reads of the others.
 */
export function movableMembersOf(source) {
  const file = ts.createSourceFile('page.component.ts', source ?? '', ts.ScriptTarget.Latest, true);
  const declared = classOf(file);
  const movable = new Map();
  const reads = [];
  if (!declared || declared.heritageClauses?.length) return { movable, reads };
  const { members } = readClass(source);
  const isHandedOn = (node) =>
    (isThis(node) && !ts.isPropertyAccessExpression(node.parent)) || Boolean(ts.forEachChild(node, isHandedOn));
  if (isHandedOn(declared)) return { movable, reads };

  for (const member of declared.members) {
    const name = member.name && ts.isIdentifier(member.name) ? member.name.text : null;
    reads.push({ name, names: readsOf(member) });
    const known = members.get(name);
    const isState =
      known?.kind === 'signal' || (known?.kind === 'plain' && !known.isWritten) || known?.kind === 'method';
    const isLifecycle = /^ng(?:On|Do|After)[A-Z]/u.test(name ?? '');
    if (!isState || isLifecycle || member.modifiers?.length) continue;
    const isKnown = (outer) => STATE.has(outer) || GLOBALS.has(outer) || TYPE_NAMES.has(outer);
    if (!outerNamesOf(member).every(isKnown)) continue;
    const trailingEnd = (at) => ts.getTrailingCommentRanges(source, at)?.at(-1)?.end ?? at;
    const from = trailingEnd(member.pos);
    const to = trailingEnd(member.end);
    movable.set(name, { from, to, text: source.slice(from, to).trim() });
  }

  return { movable, reads };
}

/**
 * The section that alone uses a movable member, by the member's name. `usesOf` gives the sections (null for the page) whose templates
 * use a member, `sharedOf` the innermost one around several. A member stays with what it reads.
 */
export function ownersOf({ movable, reads }, usesOf, sharedOf) {
  const owners = new Map();
  const needed = new Map(reads.map(({ name, names }) => [name, [...names]]));
  const settle = () => {
    for (let isStable = false; !isStable;) {
      isStable = true;
      for (const name of movable.keys()) {
        const readers = reads.filter((one) => one.name !== name && one.names.has(name));
        const around = [...readers.map((one) => one.name), ...needed.get(name).filter((read) => read !== name)]
          .map((one) => (movable.has(one) ? owners.get(one) : null))
          .filter((scope) => scope !== undefined);
        const scopes = [...usesOf(name), ...around];
        const next = owners.get(name) === null ? null : scopes.length ? sharedOf(scopes) : undefined;
        if (next === owners.get(name)) continue;
        owners.set(name, next);
        isStable = false;
      }
    }
  };
  settle();
  for (const name of movable.keys()) if (owners.get(name) === undefined) owners.set(name, null);
  settle();

  return new Map([...owners].filter(([, scope]) => scope));
}

/** The class file of the page without the members `names`. */
export function withoutMembersOf(source, { movable }, names) {
  let text = source;
  for (const { from, to } of names.map((name) => movable.get(name)).sort((a, b) => b.from - a.from))
    text = text.slice(0, from) + text.slice(to);

  return text;
}
