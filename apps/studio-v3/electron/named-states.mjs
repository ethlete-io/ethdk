import {
  ASTWithSource,
  Binary,
  BindingType,
  LiteralPrimitive,
  ParenthesizedExpression,
  parseTemplate,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { editedOf, givenOn, spanTextOf } from './split-rename.mjs';

const nodesOf = (html) => parseTemplate(html, 'baustein.html', { preserveWhitespaces: true }).nodes;
const quoted = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const attributeText = (text) => text.replaceAll('"', '&quot;');
const readOf = (name) => new RegExp(`(?<![\\w$.])${name}\\(\\)`, 'gu');
const elementsIn = (html) => {
  const found = [];
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        found.push(element);
        super.visitElement(element);
      }
    })(),
    nodesOf(html),
  );

  return found;
};
const hostsOf = (html, id) =>
  elementsIn(html).filter(({ attributes }) => attributes.some(({ name }) => name === `studio-component-${id}`));

/** For each element, the flags that alone switch one of its classes, as `[flag, class]`. */
const looksIn = (html, flags) =>
  elementsIn(html).map(({ inputs }) =>
    inputs.flatMap(({ name, type, value }) => {
      const read = /^([\w$]+)\(\)$/u.exec(value?.source?.trim() ?? '')?.[1];

      return type === BindingType.Class && flags.has(read) ? [[read, name]] : [];
    }),
  );

const plainOf = (ast) =>
  ast instanceof ASTWithSource
    ? plainOf(ast.ast)
    : ast instanceof ParenthesizedExpression
      ? plainOf(ast.expression)
      : ast;
const givenAt = (host, name) => {
  const one = givenOn(host).find((own) => spanTextOf(own) === name);
  if (!one || one.handler) return { value: false };
  const source = one.value?.source?.trim();
  if (source === undefined) return null;
  if (source === 'true' || source === 'false' || source === 'undefined') return { value: source === 'true' };
  const ast = plainOf(one.value);
  if (!(ast instanceof Binary) || ast.operation !== '===') return { source };
  const right = plainOf(ast.right);
  if (!(right instanceof LiteralPrimitive)) return { source };
  const subject = source.slice(0, source.lastIndexOf('===')).trim();

  return { source, subject, literal: right.value };
};

/** What a place gives a state, from what it gives each flag; null where two of them can be true at once. */
const stateAt = (host, flags) => {
  const given = flags.map(({ flag, word }) => ({ word, own: givenAt(host, flag) }));
  if (given.some(({ own }) => !own)) return null;
  const isOn = given.filter(({ own }) => own.value === true);
  const open = given.filter(({ own }) => own.source !== undefined);
  if (isOn.length > 1 || (isOn.length && open.length)) return null;
  if (isOn.length) return { word: isOn[0].word };
  if (!open.length) return {};
  if (open.length > 1) {
    const [{ own }] = open;
    if (own.subject === undefined || open.some((one) => one.own.subject !== own.subject)) return null;
    if (new Set(open.map((one) => one.own.literal)).size < open.length) return null;
  }

  return { expression: `${open.map(({ word, own }) => `${own.source} ? ${quoted(word)} : `).join('')}undefined` };
};

const packedReads = (html, { name, flags }) =>
  flags.reduce((text, { flag, word }) => text.replace(readOf(flag), () => `${name}() === ${quoted(word)}`), html);
const unpackedReads = (html, { name, flags }) =>
  flags.reduce((text, { flag, word }) => text.replaceAll(`${name}() === ${quoted(word)}`, () => `${flag}()`), html);

/** `html` with every place of the component `id` changed by `textOf(host)`, a new text for the attributes in `names`. */
const placed = (html, id, names, textOf) =>
  editedOf(
    html,
    hostsOf(html, id).flatMap((host) => {
      const old = givenOn(host).filter((one) => names.has(spanTextOf(one)));
      const mark = host.attributes.find(({ name }) => name === `studio-component-${id}`).sourceSpan;
      const text = textOf(host);

      return [
        ...old.map(({ sourceSpan }) => ({ from: sourceSpan.start.offset - 1, to: sourceSpan.end.offset, text: '' })),
        { from: mark.start.offset, to: mark.end.offset, text: `${mark}${text}` },
      ];
    }),
  );

/**
 * The states of a component whose looks exclude each other at all its places in `htmls`: `{ name, flags: [{ flag, word }] }`.
 * A flag that is read anywhere but in the classes of one element stays a flag. Of a component that stands already, `old` are the
 * states, which keep their names and words, and `fixed` the names of its other inputs.
 */
export const statesOf = ({ id, html, slots }, htmls, { old = [], fixed = [] } = {}) => {
  const flags = new Set(
    slots
      .filter(
        ({ name, type, default: own }) =>
          ['flag', 'value'].includes(type) && own === undefined && !fixed.includes(name),
      )
      .map(({ name }) => name),
  );
  const hosts = htmls.flatMap((one) => hostsOf(one, id));
  const used = new Set([...slots, ...old].map(({ name }) => name));
  const isOne = (own) => hosts.every((host) => stateAt(host, own));
  const nameFree = () => {
    let name = 'zustand';
    for (let number = 2; used.has(name); number++) name = `zustand${number}`;
    used.add(name);

    return name;
  };
  const isWritten = (state) => {
    const packed = packedReads(html, state);

    return !parseTemplate(packed, 'baustein.html').errors?.length && unpackedReads(packed, state) === html;
  };
  const states = [];
  for (const looks of looksIn(html, flags)) {
    const own = looks
      .map(([flag, word]) => ({ flag, word }))
      .filter(({ flag }) => [...html.matchAll(readOf(flag))].length === 1);
    const groups = old
      .filter((state) => state.flags.every(({ flag }) => own.some((one) => one.flag === flag)))
      .map(({ name, flags: words }) => ({ name, flags: [...words] }));
    const isGrouped = (flag) => groups.some((group) => group.flags.some((one) => one.flag === flag));
    for (const one of own.filter(({ flag }) => !isGrouped(flag))) {
      const group = groups.find((state) => isOne([...state.flags, one]));
      if (group) group.flags.push(one);
      else groups.push({ flags: [one] });
    }
    for (const { name, flags: words } of groups) {
      if (!name && (words.length < 2 || !hosts.length)) continue;
      const state = { name: name ?? nameFree(), flags: words };
      if (isWritten(state)) states.push(state);
    }
  }

  return states;
};

/** The slots with each of `states` in place of its flags. */
export const packedSlotsOf = (slots, states) =>
  slots.flatMap((slot) => {
    const state = states.find(({ flags }) => flags.some(({ flag }) => flag === slot.name));
    if (!state) return [slot];
    if (state.flags[0].flag !== slot.name) return [];

    return [{ name: state.name, type: 'state', options: state.flags.map(({ word }) => word), flags: state.flags }];
  });
const statesIn = (slots) => slots.filter(({ type }) => type === 'state');

export const packedTemplateOf = (html, states) => states.reduce(packedReads, html);

/** `html` with the states of the component `id` at its places; null where a place gives two looks at once. */
export const packedPlacesOf = (html, id, states) => {
  let text = html;
  for (const { name, flags } of states) {
    if (hostsOf(text, id).some((host) => !stateAt(host, flags))) return null;
    text = placed(text, id, new Set(flags.map(({ flag }) => flag)), (host) => {
      const { word, expression } = stateAt(host, flags);
      if (word) return ` ${name}="${attributeText(word)}"`;

      return expression ? ` [${name}]="${attributeText(expression)}"` : '';
    });
  }

  return text;
};

const flagsAt = (host, { name, flags }) => {
  const one = givenOn(host).find((own) => spanTextOf(own) === name);
  if (!one) return '';
  if (typeof one.value === 'string')
    return flags.map(({ flag, word }) => ` [${flag}]="${word === one.value}"`).join('');
  const { source } = one.value;
  const subject = /^[\w$.]+(?:\(\))?$/u.test(source) ? source : `(${source})`;

  return flags.map(({ flag, word }) => ` [${flag}]="${attributeText(`${subject} === ${quoted(word)}`)}"`).join('');
};

/** Known components with the flags their states stand for, as a cut reads and matches them; `states` are what `packedSplitOf` needs. */
export const flaggedOf = (known) =>
  known.map((one) => ({
    ...one,
    html: known.reduce(
      (html, { id, slots }) =>
        statesIn(slots).reduce(
          (text, state) => placed(text, id, new Set([state.name]), (host) => flagsAt(host, state)),
          html,
        ),
      statesIn(one.slots).reduce(unpackedReads, one.html),
    ),
    slots: one.slots.flatMap((slot) =>
      slot.type === 'state' ? slot.flags.map(({ flag }) => ({ name: flag, type: 'value' })) : [slot],
    ),
    states: statesIn(one.slots).map(({ name, flags }) => ({ name, flags })),
  }));

export const readsMoreOf = (one) =>
  statesIn(one.slots).some((state) => unpackedReads(one.html, state).match(readOf(state.name)));

const packedSourceOf = (source, states) =>
  states.reduce((text, { name, flags }) => {
    const type = flags.map(({ word }) => quoted(word)).join(' | ');

    return flags.reduce(
      (out, { flag }, index) =>
        out.replace(new RegExp(`  public readonly ${flag} = .*;\\n`, 'u'), () =>
          index ? '' : `  public readonly ${name} = input<${type}>();\n`,
        ),
      text,
    );
  }, source);

/**
 * A split cut with `known` as `flaggedOf` gives them, with the looks that exclude each other as states; `unfit` are the ids of
 * the known components that a place gives two looks of one state.
 */
export const packedSplitOf = (split, known) => {
  const htmls = [split, ...split.elements, ...split.components, ...split.widened].map(({ html }) => html);
  const states = new Map(known.map(({ id, states: own }) => [id, own]));
  for (const one of split.components) states.set(one.id, statesOf(one, htmls));
  for (const one of split.widened) {
    const { slots, states: old } = known.find(({ id }) => id === one.id);
    const inStates = new Set(old.flatMap(({ flags }) => flags.map(({ flag }) => flag)));
    const fixed = slots.map(({ name }) => name).filter((name) => !inStates.has(name));
    states.set(one.id, statesOf(one, htmls, { old, fixed }));
  }
  const all = [...states].filter(([, own]) => own.length);
  const unfit = new Set();
  const placesOf = (html) =>
    all.reduce((text, [id, own]) => {
      const packed = packedPlacesOf(text, id, own);
      if (packed === null) unfit.add(id);

      return packed ?? text;
    }, html);
  const placed = (one) => ({ ...one, html: placesOf(one.html) });
  const packed = (one) => {
    const own = states.get(one.id);
    const slots = packedSlotsOf(one.slots, own);

    return {
      ...one,
      html: placesOf(packedTemplateOf(one.html, own)),
      source: packedSourceOf(one.source, own),
      slots,
      inputs: slots.map(({ name }) => name),
    };
  };

  return {
    split: {
      ...placed(split),
      elements: split.elements.map(placed),
      components: split.components.map(packed),
      widened: split.widened.map(packed),
    },
    unfit: [...unfit],
  };
};
