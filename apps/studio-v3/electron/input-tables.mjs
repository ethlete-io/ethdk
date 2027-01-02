import { DomElementSchemaRegistry, TmplAstElement, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import { labelOf } from '../src/app/component-inputs.ts';
import { inputValuesAt } from './baustein-input-fields.mjs';
import { parsedOnce } from './parsed-once.mjs';
import {
  BROWSER_COLUMNS,
  isControlState,
  OPERABLE,
  REST,
  REST_ROW,
  rowIdOf,
  tableCss,
  tableOf,
  withValues,
} from './sdk-drawings.mjs';

const registry = new DomElementSchemaRegistry();
const STATES_AT_END = /(?:(?<!\\):[a-z-]+)+$/iu;
const EMPTY_SHELL = /<([a-z][\w-]*)[^>]*\sdata-drawing-shell[^>]*><\/\1>\s*/giu;
const TABLE_PARTS = new Set(['caption', 'col', 'colgroup', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']);
const holdsOperable = (markup) => new RegExp(`<et-|tabindex|<(?:${OPERABLE.join('|')})\\b`, 'iu').test(markup);
/** The columns of the states a pointer causes that `source` names: any element can be in them, only a control has the focus. */
const pointerColumnsIn = (source) =>
  BROWSER_COLUMNS.filter(({ when }) => {
    const state = when.split(':').at(-1);

    return (
      ['hover', 'active'].includes(state) && new RegExp(`:${state}(?![\\w-])|(?<![\\w])${state}:`, 'u').test(source)
    );
  });
const NONE = { tables: [], repeated: [], held: null };
const KEPT_IN_PLACE = `[data-drawing] { align-self: start !important; }
[data-use]:not([data-drawing-room='place'] *) { position: relative !important; inset: auto !important; }
[data-drawing-aside] { position: absolute !important; }
[data-drawing-layout="grid"] [data-use-cell] { display: grid; }
[data-drawing-layout="table"] [data-use-cell] { display: table; border-collapse: var(--studio-place-collapse); border-spacing: var(--studio-place-spacing); }
[data-drawing-width] [data-use-cell] { width: var(--studio-place-width) !important; }
[data-drawing-width="use"] [data-use] { box-sizing: border-box !important; width: var(--studio-place-width) !important; }
[data-drawing-height] [data-use] { box-sizing: border-box !important; height: var(--studio-place-height) !important; }
`;

export const elementsWith = (nodes, attribute) => {
  const found = [];
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        if (element.attributes.some(({ name }) => name === attribute)) found.push(element);
        super.visitElement(element);
      }
    })(),
    nodes,
  );

  return found;
};

export const attributeOf = (element, name) => element.attributes.find((one) => one.name === name);

const without = (markup, attributes) =>
  attributes
    .filter(Boolean)
    .sort((a, b) => b.sourceSpan.start.offset - a.sourceSpan.start.offset)
    .reduce(
      (text, { sourceSpan }) => text.slice(0, sourceSpan.start.offset) + text.slice(sourceSpan.end.offset),
      markup,
    );

/** `drawing` with the look of its table, also in the last of its levels: that one holds the table, and the styles of a level reach no other. */
const withTableLook = (drawing) => {
  const { css = '', levels = [] } = drawing;
  const last = levels.at(-1);

  return {
    ...drawing,
    css: `${css}${KEPT_IN_PLACE}${tableCss()}`,
    ...(last && {
      levels: [
        ...levels.slice(0, -1),
        { ...last, css: `${last.css ?? ''}${KEPT_IN_PLACE}${tableCss({ isInPlace: true })}` },
      ],
    }),
  };
};

/** What `base` draws apart from the values of `inputs` it is known to have, as one text without its `id`. */
const shapeOf = (base, { inputs, at, id }) => {
  const known = [...base.element.attributes, ...base.element.inputs].filter(({ name }) =>
    inputs.some(({ key }) => key === name && at[key] && 'value' in at[key]),
  );
  const { html, css = '', levels = [] } = base.drawingWith(without(base.markup, known));
  const placeOf = (markup) => markup.replaceAll(EMPTY_SHELL, '').replaceAll(/\s+/gu, ' ').replaceAll(' >', '>');
  const text = JSON.stringify([placeOf(html), css, levels.map((level) => [placeOf(level.html), level.css])]);

  return text.replaceAll(`studio-${id}-level-`, '');
};

/** A drawing the agent made, if it holds the component once, as it is at rest; `when` is the state of the browser it names. */
const authoredOf = ({ html }, attribute) => {
  const [top] = parsedOnce(html, 'drawing.html').nodes;
  if (!(top instanceof TmplAstElement)) return null;
  const [own, ...others] = elementsWith([top], attribute);
  if (!own || others.length) return null;
  const whens = elementsWith([top], 'data-when').map((holder) => ({ holder, when: attributeOf(holder, 'data-when') }));
  const markup = without(html, [attributeOf(top, 'data-drawing'), ...whens.map(({ when }) => when)]);
  const [element] = elementsWith(parsedOnce(markup, 'drawing.html').nodes, attribute);

  return {
    element,
    markup,
    from: 0,
    when: whens.map(({ when }) => when.value.trim()).join(' '),
    isWhenOnOwn: whens.length === 1 && [top, own].includes(whens[0].holder),
    drawingWith: (table) => ({ html: `<div data-drawing>\n${table}\n</div>\n` }),
  };
};

/** The first drawing the agent made that holds the component once and names no state of the browser. */
const authoredBaseOf = (drawn, attribute) => {
  for (const one of drawn) {
    const base = authoredOf(one, attribute);
    if (base && !base.when) return { ...base, isSizedByPlace: one.isSizedByPlace };
  }

  return null;
};

const statesIn = (when) => when.split(':').filter(Boolean).sort().join(':');

/** The state of a cell that `one` names for the component itself; undefined for any other, also where the cell would show it on another element. */
const cellStateOf = ({ element, markup, when, isWhenOnOwn }, { attribute, controls }) => {
  const states = STATES_AT_END.exec(when)?.[0] ?? '';
  const place = when.slice(0, when.length - states.length).trim();
  const before = markup.slice(0, element.sourceSpan.start.offset);
  const isOwn = isWhenOnOwn && ['', `[${attribute}]`, element.name].includes(place);
  const isControlled = [...element.attributes, ...element.inputs].some(({ name }) => controls.includes(name));
  if (!isOwn || isControlled || !OPERABLE.includes(element.name) || holdsOperable(before)) return undefined;

  return BROWSER_COLUMNS.find((column) => statesIn(column.when) === statesIn(states))?.when;
};

/** The place Studio drew itself: the table stands where the component stands, all around it stays. */
export const placedBaseOf = (own, width) => {
  if (!own || own.error) return null;
  const levels = own.levels ?? [];
  const last = levels.at(-1) ?? own;
  const [marked] = elementsWith(
    parsedOnce(last.html, 'drawing.html', { preserveWhitespaces: true }).nodes,
    'data-drawing',
  );
  if (!marked) return null;
  const { start, end } = marked.sourceSpan;
  const html = without(last.html, [attributeOf(marked, 'data-drawing')]);
  const cut = last.html.length - html.length;
  const markup = html.slice(start.offset, end.offset - cut);
  const [element] = parsedOnce(markup, 'drawing.html').nodes;
  const placedAs = (tag, table) =>
    `${html.slice(0, start.offset)}<${tag} data-drawing${width ? '' : ' data-drawing-unmeasured'}>\n${table}\n</${tag}>${html.slice(end.offset - cut)}`;
  const holder = parsedOnce(placedAs('div', ''), 'drawing.html').errors ? 'span' : 'div';
  const drawingWith = (table) => {
    const text = placedAs(holder, table);

    return levels.length
      ? { ...own, levels: [...levels.slice(0, -1), { ...last, html: text }] }
      : { ...own, html: text };
  };

  return { element, markup, from: 0, width, drawingWith };
};

const looksShownBy = (drawn, attribute, lookOf) =>
  new Set(
    drawn.flatMap(({ html }) => {
      const [top] = parsedOnce(html, 'drawing.html').nodes;
      const whens = elementsWith([top], 'data-when');
      if (whens.length > 1) return [];
      const when = whens[0] && STATES_AT_END.exec(attributeOf(whens[0], 'data-when').value.trim())?.[0];

      return elementsWith([top], attribute).map((element) => lookOf(element, when));
    }),
  );

const rowsOf = (fields, at) =>
  fields.map(({ definition: { key, kind, choices }, start }) => {
    const known =
      at[key] && 'value' in at[key] ? at[key].value : at[key]?.reason === 'expression' ? undefined : start.value;
    const rest = kind === 'flag' && known === undefined && at[key]?.reason !== 'expression' ? false : known;
    const label = labelOf(key);
    const titleOf = (value) => (kind === 'state' ? labelOf(value) : `${label}: ${value ? 'An' : 'Aus'}`);

    return {
      key,
      kind,
      label,
      rest,
      rows: (choices ?? [false, true]).map((value) => ({
        id: value === rest ? REST_ROW : rowIdOf({ [key]: value }),
        title: titleOf(value),
        word: kind === 'flag' && !value ? '' : kind === 'state' ? labelOf(value) : label,
        values: value === rest ? {} : { [key]: value },
      })),
    };
  });

const sameText = (one, other) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** The title of a row with the `names` of the drawings it shows, without one that `known` already says. */
const withNames = (title, names, known) =>
  names
    .filter((name, at) => ![...known, title, ...names.slice(0, at)].some((one) => sameText(one, name)))
    .reduce((text, name) => `${text} · ${name}`, title);

/** The tables of `rows` with their titles: the first two unions as pairs, every other value once below the look at rest. */
const groupsOf = (inputs) => {
  const unions = inputs.filter(({ kind }) => kind === 'state');
  const [first, second] = unions;
  const paired = second ? [first, second] : [];
  const single = unions.filter((union) => !paired.includes(union));
  const [named] = second ? [] : single;
  const restTitle = named?.rows.find(({ id }) => id === REST_ROW)?.title ?? REST;
  const rest = { id: REST_ROW, title: restTitle, values: {} };
  const others = inputs
    .filter((input) => !paired.includes(input))
    .flatMap(({ kind, label, rows }) =>
      rows
        .filter(({ id }) => id !== REST_ROW)
        .map((row) => (kind === 'state' && second ? { ...row, title: `${label}: ${row.title}` } : row)),
    );
  const hasPairedRest = paired.length > 0 && paired.every(({ rest: value }) => value !== undefined);

  return [
    ...(second
      ? first.rows.map((outer) => ({
          name: outer.title,
          rows: second.rows.map((row) => ({ ...row, values: { ...outer.values, ...row.values } })),
        }))
      : []),
    { name: '', rows: others.length || !second ? [...(hasPairedRest ? [] : [rest]), ...others] : [] },
  ];
};

/**
 * The drawings of what the inputs of a component declare, each value beside the states of the browser: none for one whose
 * inputs declare no set of values. `drawn` are the drawings the agent made, a row they show in full is left out;
 * `placed` are those of the places without them, each with its `id`;
 * `placedIn` gives without them the drawing of a place by the key of its levels. `repeated` holds what of `drawn` and `placed` a cell shows in every respect,
 * `held` the one of them that comes back while a value is tried. The name of one of `drawn` at rest goes to the row that shows it.
 */
export const inputTablesOf = ({ id, name, attribute }, { fields, drawn, placed = [], placedIn, source, css = '' }) => {
  const sets = fields.filter(
    ({ definition: { kind, choices } }) => kind === 'flag' || (kind === 'state' && choices.length > 1),
  );
  if (!sets.length) return NONE;
  const baseOf = (key) => (drawn.length ? authoredBaseOf(drawn, attribute) : placedIn(key));
  const base = baseOf(`${id}-use-inputs-1`);
  if (!base) return NONE;
  const tag = base.element.name;
  const isSizedByPlace = !!base.isSizedByPlace;
  const controlFlags = sets.filter(({ definition: { key, kind } }) => kind === 'flag' && isControlState(key));
  const inputs = rowsOf(sets, inputValuesAt(sets, base.element));
  const rests = Object.fromEntries(inputs.map(({ key, rest }) => [key, rest]));
  const lookOf = (values, when = '') => JSON.stringify([inputs.map(({ key }) => values[key] ?? null), when]);
  const isOperable = OPERABLE.includes(tag) || holdsOperable(source);
  const controls = controlFlags.map(({ definition: { key } }) => key);
  if (!controls.includes('disabled') && registry.hasProperty(tag, 'disabled', [])) controls.push('disabled');
  const columns = [
    { title: REST, values: {} },
    ...(isOperable ? BROWSER_COLUMNS : pointerColumnsIn(`${source}\n${css}`)),
    ...controls.map((key) => ({ title: labelOf(key), values: { [key]: true } })),
  ];
  const shown = looksShownBy(drawn, attribute, (element, when) => {
    const at = inputValuesAt(sets, element);

    return lookOf(Object.fromEntries(rowsOf(sets, at).map(({ key, rest }) => [key, rest])), when);
  });
  const isNew = ({ values }) =>
    columns.some((column) => !shown.has(lookOf({ ...rests, ...values, ...column.values }, column.when)));
  const cellOf = (used) => (values, when) => {
    const width = used.width ? ` style="width: ${used.width}px"` : '';

    return `<div data-use-cell${width}${when ? ` data-use-when="${when}"` : ''}>\n@if (true) {${withValues(used.markup, { element: used.element, from: used.from, values })}}\n</div>`;
  };
  const groups = groupsOf(inputs.filter(({ key }) => !controls.includes(key)))
    .map((group) => ({ ...group, rows: group.rows.filter(isNew) }))
    .filter(({ rows }) => rows.length && (rows.length > 1 || rows[0].id !== REST_ROW || columns.length > 1));

  const rowOfLook = new Map(
    groups
      .flatMap(({ rows }) =>
        rows.flatMap((row) =>
          columns.map((column) => [lookOf({ ...rests, ...row.values, ...column.values }, column.when), row]),
        ),
      )
      .reverse(),
  );
  const shapeIn = (one, key, when) => {
    const at = inputValuesAt(sets, one.element);

    return {
      look: lookOf(Object.fromEntries(rowsOf(sets, at).map(({ key: input, rest }) => [input, rest])), when),
      shape: shapeOf(one, { inputs, at, id: key }),
    };
  };
  const { shape: drawnShape } = shapeIn(base, drawn.length ? 'data-drawing' : `${id}-use-inputs-1`);
  const rowShowing = (one, key) => {
    if (!one) return undefined;
    const when = one.when ? cellStateOf(one, { attribute, controls }) : '';
    if (when === undefined) return undefined;
    const { look, shape } = shapeIn(one, key, when);

    return shape === drawnShape ? rowOfLook.get(look) : undefined;
  };
  const rowOfDrawn = new Map(
    drawn.map((one) => [
      one,
      !!one.isSizedByPlace === isSizedByPlace ? rowShowing(authoredOf(one, attribute), 'data-drawing') : undefined,
    ]),
  );
  const repeated = [
    ...drawn.filter((one) => rowOfDrawn.get(one)),
    ...placed.filter((one) => rowShowing(placedBaseOf(one, one.width), one.id ?? id)),
  ];
  const drawnAtRest = drawn.filter((one) => !authoredOf(one, attribute)?.when);
  const namesIn = (row) => drawnAtRest.filter((one) => rowOfDrawn.get(one) === row).map((one) => one.name);
  const titledRowsOf = (group) =>
    group.rows.map((row) => ({ ...row, title: withNames(row.title, namesIn(row), [row.word ?? '', group.name]) }));

  /** One row has no title beside it, so its table carries it. */
  const titleOf = (group) => {
    const [only, ...others] = group.rows;
    const isNamed = !others.length && only.title !== REST;
    const title = [group.name, isNamed && only.title].filter(Boolean).join(' · ') || name;

    return others.length ? title : withNames(title, namesIn(only), [only.word ?? '', only.title, group.name]);
  };
  const first = drawn.length
    ? drawn.find((one) => !repeated.includes(one) || !authoredOf(one, attribute).when)
    : placed[0];

  const tables = groups.map((group, index) => {
    const key = `${id}-use-inputs-${index + 1}`;
    const used = index ? baseOf(key) : base;
    const drawing = used.drawingWith(
      tableOf({
        columns,
        rows: titledRowsOf(group),
        cellOf: cellOf(used),
        isUse: true,
        canStack: !TABLE_PARTS.has(tag),
      }),
    );

    return {
      ...withTableLook(drawing),
      id: key,
      name: titleOf(group),
      isTable: true,
      ...(isSizedByPlace && { isSizedByPlace }),
      isRest: group.rows.some(
        ({ id: row, values }) => row === REST_ROW && lookOf({ ...rests, ...values }) === lookOf(rests),
      ),
    };
  });

  return { tables, repeated, held: repeated.includes(first) ? first : null };
};
