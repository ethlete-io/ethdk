import { createCssSelectorFromNode } from '@angular/compiler';
import ts from 'typescript';
import { sdkMatcher } from './sdk-hosts.mjs';
import { classOf } from './split-class.mjs';

const WRITABLE = new Set(['signal', 'linkedSignal']);
const SETTERS = new Set(['set', 'update']);
const SETS = new Set([...SETTERS, 'two-way']);
/** Events the browser fires in one go with another one, or at more than one place of the page. */
const JOINT_EVENT = /^(?:blur|focus|change$|(?:mouse|pointer)(?:enter|leave|over|out)$)/u;

const isThis = (node) => node.kind === ts.SyntaxKind.ThisKeyword;
const isField = (node) => ts.isPropertyAccessExpression(node) && isThis(node.expression);

/**
 * What the class of a page does with its signals: `writable` as the names a section can set through a `model()`, `writersOf(name)`
 * as the members that set it, and `isSetAlone(name)` when it is set without a call from the template or handed to other code.
 */
export function readSignals(source) {
  const file = ts.createSourceFile('page.component.ts', source ?? '', ts.ScriptTarget.Latest, true);
  const writable = new Set();
  const loose = new Set();
  const members = [];
  for (const member of classOf(file)?.members ?? []) {
    const name = member.name?.getText() ?? null;
    const value = member.initializer;
    if (
      value &&
      ts.isCallExpression(value) &&
      WRITABLE.has(value.expression.getText()) &&
      !/\bequal\b/u.test(value.getText())
    )
      writable.add(name);
    const isCalled = ts.isMethodDeclaration(member) || Boolean(value && ts.isArrowFunction(value));
    const known = { name, isCalled, sets: new Set(), reaches: new Set() };
    members.push(known);
    const visit = (node) => {
      if (isField(node)) {
        const { parent } = node;
        const field = node.name.text;
        const isCall = ts.isCallExpression(parent) && parent.expression === node;
        const isPart = ts.isPropertyAccessExpression(parent);
        known.reaches.add(field);
        if (isPart && SETTERS.has(parent.name.text)) known.sets.add(field);
        else if (!isCall && !(isPart && parent.name.text === 'asReadonly')) loose.add(field);
      }
      ts.forEachChild(node, visit);
    };
    visit(member);
  }

  const writersOf = (name) => {
    const writers = new Set(members.filter(({ sets }) => sets.has(name)));
    // A Set also visits what is added while it is walked.
    for (const writer of writers)
      for (const member of members) if (writer.name !== null && member.reaches.has(writer.name)) writers.add(member);

    return writers;
  };

  return {
    writable,
    writersOf: (name) => new Set([...writersOf(name)].map((member) => member.name)),
    isSetAlone: (name) => loose.has(name) || [...writersOf(name)].some(({ isCalled }) => !isCalled),
  };
}

const isOneStep = (one, other) =>
  one.event === other.event ||
  [one, other].some(({ event }) => event.target || JOINT_EVENT.test(event.name)) ||
  one.elements.includes(other.elements.at(-1)) ||
  other.elements.includes(one.elements.at(-1));

/**
 * True when the sections can take the value of the signal `name` in place of the signal. A section sees a new value only with the next
 * drawing, so the signal itself still goes in where one step both sets it on one side and reads or sets it on another.
 * `uses` maps each name to what the template does with it, `owner` is the section that holds the signal, null for the page.
 */
export function isValueEnough(name, { kind }, signals, uses, owner = null) {
  if (kind !== 'signal' && kind !== 'rows') return false;
  const own = uses.get(name);
  const taken = own.filter(({ scope }) => scope !== owner);
  if (taken.some(({ form }) => form !== 'read' && !SETS.has(form))) return false;
  const touches = taken.filter(({ form, listener }) => listener || SETS.has(form));
  if (!touches.length || kind === 'rows') return true;
  if (!signals.writable.has(name) || signals.isSetAlone(name)) return false;
  const writers = signals.writersOf(name);
  const others = [
    ...own.filter(({ listener }) => listener).map((use) => ({ ...use, isSet: SETS.has(use.form) })),
    ...[...writers].flatMap((writer) =>
      (uses.get(writer) ?? []).filter(({ listener }) => listener).map((use) => ({ ...use, scope: owner, isSet: true })),
    ),
  ];

  return !touches.some((touch) =>
    others.some(
      (other) =>
        other.scope !== touch.scope &&
        (other.isSet || SETS.has(touch.form)) &&
        isOneStep(touch.listener, other.listener),
    ),
  );
}

export const isSetting = ({ form }) => SETS.has(form);

/** The type of the value in a signal type, or null where it is not known. */
export const valueTypeOf = (type) => /^(?:Writable)?Signal<(.*)>$/su.exec(type ?? '')?.[1] ?? null;

/** The input names the SDK parts on a tag have, so a binding there would go to them too. */
const sdkInputsOn = (element) => {
  const names = new Set();
  sdkMatcher().match(createCssSelectorFromNode(element), (_, { inputs }) => {
    for (const name of Object.keys(inputs)) names.add(name);
  });

  return names;
};

/** True when an input `name` on the tag of a section can only mean the section: nothing else on the tag has or takes that name. */
export const isFreeOnTag = (name, element) =>
  !/^(?:class|style|on.*)$/iu.test(name) &&
  ![...element.attributes, ...element.inputs, ...element.outputs].some(
    (one) => one.name === name || one.name === `${name}Change`,
  ) &&
  !sdkInputsOn(element).has(name);
