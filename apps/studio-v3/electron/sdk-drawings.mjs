import {
  DomElementSchemaRegistry,
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstRecursiveVisitor,
  TmplAstText,
  LiteralPrimitive,
  tmplAstVisitAll,
} from '@angular/compiler';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, relative } from 'node:path';
import { TITLE_SIZE_MIN, TITLE_SIZE_PROPERTY } from '../src/canvas/table-title-size.ts';
import { bausteineIn } from './bausteine.mjs';
import { scaffoldDesignComponent } from './design-component.mjs';
import { missingBausteineIn } from './design-refusals.mjs';
import { drawingIdsOf } from './drawings-file.mjs';
import { AROUND_CSS } from './own-drawing.mjs';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { themesIn, THEMES_FILE } from './product-themes.mjs';
import { sdkClasses, sdkClassesOn, sdkPartIdsOn, sdkPartsOn } from './sdk-hosts.mjs';

export const OPERABLE = ['a', 'button', 'input', 'select', 'summary', 'textarea'];
const BROWSER_STATES = { Hover: ':hover', Focus: ':focus-visible', Active: ':hover:active' };
/** The title of a component as it stands without a value or state of its own. */
export const REST = 'Default';
/** The id of the row or column all others beside it are compared with. */
export const REST_ROW = 'rest';
const registry = new DomElementSchemaRegistry();
const CONTROLS = ['button', 'input', 'select', 'textarea'];

/** Whether each control of the browser can be in the state `key` and a plain element cannot. */
export const isControlState = (key) =>
  CONTROLS.every((tag) => registry.hasProperty(tag, key, [])) && !registry.hasProperty('div', key, []);

const wordsOf = (key) => {
  const words = key.replace(/([\p{Ll}\d])(\p{Lu})/gu, (_, before, after) => `${before} ${after.toLowerCase()}`);

  return words.charAt(0).toUpperCase() + words.slice(1);
};

const escaped = (text) => text.replace(/[&<>"{}@]/gu, (char) => `&#${char.codePointAt(0)};`);

const contentOf = (element, markup) => {
  const pieces = element.children.map((child) => {
    if (child instanceof TmplAstText) return { text: child.value.trim() };
    if (child instanceof TmplAstBoundText)
      return { text: '', bound: markup.slice(child.sourceSpan.start.offset, child.sourceSpan.end.offset).trim() };
    const isPlain =
      child instanceof TmplAstElement &&
      !child.inputs.length &&
      !child.outputs.length &&
      !child.children.length &&
      !sdkPartsOn(child).parts.some(({ kind }) => sdkClasses().find(({ name }) => name === kind)?.holdsContent);

    return isPlain ? { icon: markup.slice(child.sourceSpan.start.offset, child.sourceSpan.end.offset) } : null;
  });
  if (pieces.includes(null)) return null;
  const isBound = pieces.some(({ bound }) => bound);

  const text = pieces
    .map((piece) => piece.text)
    .filter(Boolean)
    .join(' ');

  return {
    text,
    isBound,
    markupWith: (label) => {
      const labelAt = text ? -1 : pieces.findIndex(({ icon }) => !icon);

      return pieces.map((piece, at) => piece.icon ?? escaped(at === labelAt ? label : piece.text)).join('');
    },
    boundMarkup: pieces.map(({ icon, bound, text: own }) => icon ?? bound ?? escaped(own)).join(''),
    icons: pieces.flatMap(({ icon }) => icon ?? []),
  };
};

const partOf = (kind) => sdkClasses().find(({ name }) => name === kind).part;

const ownOpenerOf = ({ kind, openers = [] }, folder) =>
  openers
    .map((path) => path.at(-1))
    .find(({ file, offset }) => {
      const stand = standOf(parseTemplate(textOf(join(folder, file)), file).nodes, offset);

      return stand && sdkPartIdsOn(stand.element).has(partOf(kind));
    });

/** What a use holds without its words: two uses of the same build look alike in every drawing. */
const buildOf = ({ element, markupWith }) =>
  `${element.name} ${markupWith('').replace(/<([\w-]+)[^>]*>|[^<>]+/gu, '<$1>')}`;

function* samplesOf(kind, places, folder) {
  const samples = places
    .filter((place) => place.kind === kind && place.markup && !place.isInSdk && !ownOpenerOf(place, folder))
    .flatMap((place) => {
      const { markup } = place;
      const [element] = parseTemplate(markup, 'use.html').nodes;
      const content = element instanceof TmplAstElement ? contentOf(element, markup) : null;

      return content && (content.text || content.isBound || content.icons.length)
        ? [{ element, place, ...content }]
        : [];
    });
  yield* samples.filter(({ text, isBound }) => text && !isBound);
  const unfilled = [];
  for (const sample of samples.filter(({ text, isBound }) => !text || isBound)) {
    const filled = sample.isBound && inFirstEntry(sample, folder);
    if (filled) yield filled;
    else unfilled.push(sample);
  }
  yield* unfilled;
}

const shownOf = (values) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === undefined ? {} : { value }]));

const startsOf = (kind) =>
  Object.assign(
    {},
    ...Object.entries(sdkClasses().find(({ name }) => name === kind).inputs).map(([key, { default: start }]) =>
      shownOf({ [key]: start }),
    ),
  );

const attributeOf = ([key, value]) => (typeof value === 'boolean' ? `[${key}]="${value}"` : `${key}="${value}"`);

const standOf = (nodes, offset) => {
  let found = null;
  let around = [];
  let lets = [];
  const inside = (node, visit) => {
    const [outer, outerLets] = [around, lets];
    around = [...around, node];
    visit();
    around = outer;
    lets = outerLets;
  };
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        if (element.sourceSpan.start.offset === offset) found = { element, around, lets };
        else inside(element, () => super.visitElement(element));
      }
      visitTemplate(template) {
        inside(template, () => super.visitTemplate(template));
      }
      visitForLoopBlock(block) {
        inside(block, () => super.visitForLoopBlock(block));
      }
      visitIfBlockBranch(branch) {
        inside(branch, () => super.visitIfBlockBranch(branch));
      }
      visitLetDeclaration(declaration) {
        lets = [...lets, declaration];
      }
    })(),
    nodes,
  );

  return found;
};

/** What the markup of `element` gives the inputs of `kind`; an input whose value only the running page knows is empty. */
const givenTo = (kind, element) => {
  const { inputs } = sdkClasses().find(({ name }) => name === kind);
  const written = element.attributes.map(({ name, value }) => [
    name,
    inputs[name]?.type === 'boolean' ? value !== 'false' : value,
  ]);
  const bound = element.inputs.map(({ name, value }) => [
    name,
    value.ast instanceof LiteralPrimitive ? value.ast.value : undefined,
  ]);

  return shownOf(Object.fromEntries([...written, ...bound].filter(([name]) => name in inputs)));
};

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const stepsBefore = (nodes, offset) =>
  nodes
    .filter((node) => node.sourceSpan.start.offset < offset)
    .sort((a, b) => a.sourceSpan.start.offset - b.sourceSpan.start.offset);

const aliasesOf = ({ contextVariables }) =>
  contextVariables.filter(({ name, value }) => name !== value).map(({ name, value }) => `let ${name} = ${value}`);

const openingOf = (steps) =>
  steps
    .map((node) =>
      node instanceof TmplAstForLoopBlock
        ? `@for (${node.item.name} of (${node.expression.source}).slice(0, 1); ${['track $index', ...aliasesOf(node)].join('; ')}) {`
        : `@let ${node.name} = ${node.value.source};`,
    )
    .join('\n');

const isLoop = (node) => node instanceof TmplAstForLoopBlock;
const isRead = (name, text) => new RegExp(`(?<![\\w.$-])${name}\\(`, 'u').test(text);

/** The class the markup `text` reads from, an input followed to where its component is used; null where that cannot be said. */
const originOf = (path, text, folder) => {
  const { file } = path.at(-1);
  const source = textOf(join(folder, file.replace(/\.html$/u, '.component.ts')));
  const inputs = [...source.matchAll(/(\w+)\s*=\s*(?:input|model)(?:\.required)?\b/gu)].map(([, name]) => name);
  const read = inputs.filter((name) => isRead(name, text));
  if (!read.length) return { source, opening: '', closing: '', filled: (own) => own };
  const members = [...source.matchAll(/^ {2}(?:(?:public|protected|private|readonly) )*(\w+)(?:\s*=|\(|<|:)/gmu)].map(
    ([, name]) => name,
  );
  if (path.length < 2 || members.some((name) => !inputs.includes(name) && isRead(name, text))) return null;
  const { file: outerFile, offset } = path.at(-2);
  const page = textOf(join(folder, outerFile));
  const stand = standOf(parseTemplate(page, outerFile).nodes, offset);
  if (!stand || stand.around.some((node) => node.variables?.length || node.expressionAlias)) return null;
  const given = new Map(stand.element.inputs.map(({ name, value }) => [name, value.source]));
  for (const { name, value } of stand.element.attributes) given.set(name, `'${value.replaceAll("'", "\\'")}'`);
  if (read.some((name) => !given.has(name))) return null;
  const fill = (own) =>
    read.reduce(
      (filled, name) => filled.replace(new RegExp(`(?<![\\w.$-])${name}\\(\\)`, 'gu'), () => `(${given.get(name)})`),
      own,
    );
  const steps = stepsBefore([...stand.around.filter(isLoop), ...stand.lets], offset);
  const opening = openingOf(steps);
  const outer = originOf(path.slice(0, -1), opening + fill(text), folder);

  return (
    outer && {
      source: outer.source,
      opening: `${outer.opening}\n${outer.filled(opening)}`,
      closing: '}'.repeat(steps.filter(isLoop).length) + outer.closing,
      filled: (own) => outer.filled(fill(own)),
    }
  );
};

const cssOf = (file, { folder, dir, at }) =>
  textOf(join(folder, file.replace(/\.html$/u, '.css')))
    .replace(/:host\(((?:[^()]|\([^()]*\))*)\)/gu, (_, asked) => `[data-use-host="${at}"]${asked}`)
    .replace(/:host(?![\w-])/gu, `[data-use-host="${at}"]`)
    .replace(/url\(\s*(['"]?)(\.{1,2}\/[^'")]+)\1\s*\)/gu, (_, quote, url) => {
      const from = relative(join(folder, dir), join(folder, dirname(file), url)).replaceAll('\\', '/');

      return `url(${quote}${posix.normalize(from)}${quote})`;
    });

const shellsOf = (path, folder, inner) =>
  path.flatMap(({ file, offset }, at) => {
    const stand = standOf(parseTemplate(textOf(join(folder, file)), file).nodes, offset);
    const around = at === path.length - 1 ? inner : [...(stand?.around ?? []), stand?.element];

    return around
      .filter((node) => node instanceof TmplAstElement)
      .map((node) => ({ node, host: node === stand?.element ? at + 1 : null }));
  });

const shellTagOf = ({ node, host }) => {
  const tag = /^[a-z][a-z0-9]*$/u.test(node.name) && !sdkPartsOn(node).parts.length ? node.name : 'div';
  const look = node.attributes
    .filter(({ name }) => name === 'class' || name === 'style')
    .map(({ sourceSpan }) => sourceSpan.toString());

  return [
    `<${[tag, 'data-use-around', ...(host ? [`data-use-host="${host}"`] : []), ...look].join(' ')}>`,
    `</${tag}>`,
  ];
};

const holdsTrigger = (opener) => {
  const parts = sdkPartIdsOn(opener);

  return opener.children.some(
    (node) => node instanceof TmplAstElement && [...sdkPartIdsOn(node)].some((part) => parts.has(part)),
  );
};

/** The input that opens the layer of `opener`: the only true or false its part both takes and changes itself. */
const openKeyOf = (opener, part) =>
  [...sdkClassesOn(opener)]
    .filter((one) => one.part === part)
    .flatMap(({ inputs }) => Object.entries(inputs))
    .find(([, { type, twoWay }]) => twoWay && type === 'boolean')?.[0];

const cutsFor = (element, values, mark = '') => {
  const at = element.sourceSpan.start.offset + 1 + element.name.length;
  const written = [...element.attributes, ...element.inputs, ...element.outputs]
    .filter(({ name }) => name in values || (name.endsWith('Change') && name.slice(0, -6) in values))
    .map(({ sourceSpan }) => ({ from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: '' }));
  const added = Object.entries(values)
    .map((entry) => ` ${attributeOf(entry)}`)
    .join('');

  return [{ from: at, to: at, text: mark + added }, ...written];
};

const readingOf = (place, folder, { around, lets, offset, text }) => {
  if (around.some((node) => node.variables?.length || node.expressionAlias)) return null;
  const steps = stepsBefore([...around.filter(isLoop), ...lets], offset);
  const opening = openingOf(steps);
  const origin = originOf(place.path, opening + text, folder);

  return (
    origin && {
      opening: `${origin.opening}\n${origin.filled(opening)}`,
      closing: '}'.repeat(steps.filter(isLoop).length) + origin.closing,
      source: origin.source,
      filled: origin.filled,
    }
  );
};

const inFirstEntry = (sample, folder) => {
  if (!sample.place.path) return null;
  const { file, offset } = sample.place.path.at(-1);
  const stand = standOf(parseTemplate(textOf(join(folder, file)), file).nodes, offset);
  const reading = stand && readingOf(sample.place, folder, { ...stand, offset, text: sample.boundMarkup });

  return reading?.closing ? { ...sample, reading, markupWith: () => reading.filled(sample.boundMarkup) } : null;
};

/** `markup`, which starts at `from` of its file, with `values` at `element`, marked as the use. */
export const withValues = (markup, { element, from: start, values, more = [] }) => {
  const cuts = new Map([...cutsFor(element, values, ' data-use'), ...more].map((one) => [one.from, one]));

  return [...cuts.values()]
    .sort((a, b) => b.from - a.from)
    .reduce((text, { from, to, text: put }) => text.slice(0, from - start) + put + text.slice(to - start), markup);
};

/** A use as it stands on its page; null where a value comes from outside the class it reads from. */
const useOf = (place, folder) => {
  const { file, offset } = place.path.at(-1);
  const page = textOf(join(folder, file));
  const stand = standOf(parseTemplate(page, file).nodes, offset);
  if (!stand) return null;
  const { element, around, lets } = stand;
  const openers = new Set((place.openers ?? []).map((path) => path.at(-1)).map((at) => `${at.file}:${at.offset}`));
  const isOpener = (node) => openers.has(`${file}:${node.sourceSpan.start.offset}`);
  const inSdk = place.isInSdk
    ? around.findLast((node) => node instanceof TmplAstElement && sdkPartsOn(node).parts.length)
    : null;
  const holder = around.find((node) => node === inSdk || isOpener(node));
  const ownOpener = ownOpenerOf(place, folder);
  const opener = ownOpener && around.find((node) => node.sourceSpan.start.offset === ownOpener.offset);
  if (ownOpener && (ownOpener.file !== file || !opener)) return null;
  const openKey = opener && openKeyOf(opener, partOf(place.kind));
  const root = holder ?? element;
  const outer = holder ? around.slice(0, around.indexOf(holder)) : around;
  const { start, end } = root.sourceSpan;
  const markup = page.slice(start.offset, end.offset);
  const reading = readingOf(place, folder, { around: outer, lets, offset: start.offset, text: markup });
  if (!reading) return null;
  const shells = shellsOf(place.path, folder, outer).map(shellTagOf);

  return {
    opening: reading.opening,
    closing: reading.closing,
    source: reading.source,
    tag: element.name,
    given: givenTo(place.kind, element),
    cssFor: (dir) => place.path.map((one, at) => cssOf(one.file, { folder, dir, at })).join('\n'),
    openKey,
    markupWith: (values, { isOpened = false } = {}) => {
      const shell = holder && isOpener(holder) && holdsTrigger(holder) ? holder : null;
      const opened = isOpened ? opener : null;
      const more = [...new Set([shell, opened])]
        .filter(Boolean)
        .flatMap((node) =>
          cutsFor(node, node === opened ? { [openKey]: true } : {}, node === shell ? ' data-use-around' : ''),
        );
      const next = withValues(markup, { element, from: start.offset, values, more });

      return [
        ...shells.map(([open]) => open),
        reading.filled(next),
        ...shells.map(([, close]) => close).reverse(),
      ].join('');
    },
  };
};

/** A use from its tag alone, with its plain attributes and text; null when that leaves a required input or the content empty. */
const knownUseOf = (kind, places, folder) => {
  const own = sdkClasses().find(({ name }) => name === kind);
  for (const { markup } of places.filter(
    (place) => place.kind === kind && place.markup && !ownOpenerOf(place, folder),
  )) {
    const [element] = parseTemplate(markup, 'use.html').nodes;
    if (!(element instanceof TmplAstElement)) continue;
    const given = element.attributes.map(({ name }) => name);
    if (Object.entries(own.inputs).some(([key, { required }]) => required && !given.includes(key))) continue;
    const text = contentOf(element, markup)?.text ?? '';
    if (own.holdsContent && !text) continue;

    return {
      opening: '',
      closing: '',
      tag: element.name,
      given: givenTo(kind, element),
      cssFor: () => '',
      markupWith: (values) => {
        const kept = element.attributes.filter(({ name }) => !(name in values));
        const attributes = [
          ...kept.map(({ sourceSpan }) => sourceSpan.toString()),
          ...Object.entries(values).map(attributeOf),
        ];

        return `<${[element.name, 'data-use', ...attributes].join(' ')}>${escaped(text)}</${element.name}>`;
      },
    };
  }

  return null;
};

const NOT_DRAWN = 'Diese Komponente lässt sich hier nicht allein zeigen. Auf deinen Seiten siehst du sie im Einsatz.';

export const rowIdOf = (values, when) =>
  when ??
  (Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ') ||
    REST_ROW);

export const BROWSER_COLUMNS = Object.entries(BROWSER_STATES).map(([title, when]) => ({ title, when, values: {} }));
const idOf = ({ id, values = {}, when }) => escaped(id ?? rowIdOf(values, when));
const nameOf = (kind) => wordsOf(kind.replace(/Component$/u, ''));
const titleOf = (kind, { prefix, title }) =>
  [prefix && nameOf(kind), title].filter(Boolean).join(' · ') || nameOf(kind);

export const tableOf = ({ columns, rows, cellOf, isUse = false, hasTitles = rows.length > 1, canStack = true }) => {
  const headOf = (column) => `<th scope="col" data-use-column="${idOf(column)}">${column.title}</th>`;

  return [
    isUse ? '<table data-use-table>' : '<table>',
    ...(columns.length > 1 ? [`<tr>${hasTitles ? '<td></td>' : ''}${columns.map(headOf).join('')}</tr>`] : []),
    ...rows.map((row) => {
      const rowName = row.title || REST;
      const cells = columns.map((column) => {
        const stateName = column.title;
        const cellName = rowName === stateName ? rowName : `${rowName} · ${stateName}`;
        const title = canStack && columns.length > 1 ? `<span data-use-cell-title>${escaped(cellName)}</span>` : '';

        return `<td data-use-column="${idOf(column)}">${title}${cellOf({ ...row.values, ...column.values }, column.when)}</td>`;
      });

      return `<tr data-use-line="${idOf(row)}">${hasTitles ? `<th scope="row">${escaped(row.title)}</th>` : ''}${cells.join('')}</tr>`;
    }),
    '</table>',
  ].join('\n');
};

/** The canvas fills `studioRows` by that name (`PAIR_ROWS`): under another name no row shows. */
const pairRowsOf = (use) =>
  [
    '@for (studioRow of $any(this).studioRows; track studioRow.id) {',
    '<div [attr.data-use-row]="studioRow.id"><div data-use-title [attr.data-use-also]="studioRow.also">{{ studioRow.title }}</div>',
    use,
    '</div>',
    '}',
  ].join('');

const hasNamedRow = (rows) => rows.some(({ title }) => title);

const inputsOf = (kind, { tag, themes, defaultTheme, starts }) => {
  const own = sdkClasses().find(({ name }) => name === kind);
  const inputs = Object.entries(own.inputs).filter(([, { creationOnly }]) => !creationOnly);
  const lists = inputs.filter(([key, { values, open }]) => values && !open && !registry.hasProperty(tag, key, []));
  const flags = inputs
    .filter(([, { type, default: start }]) => type === 'boolean' && start !== true)
    .map(([key]) => key);
  const colours = inputs.filter(([, { theme }]) => theme).map(([key]) => key);
  const flagOf = (key) => flags.find((flag) => key.startsWith(flag) && /^\p{Lu}/u.test(key.slice(flag.length)));
  const restOf = (key) =>
    starts[key]?.value ?? (own.inputs[key].theme && own.inputs[key].unset ? defaultTheme : undefined);
  const valueIdOf = (key, value) => (value === restOf(key) ? REST_ROW : rowIdOf({ [key]: value }));
  const [colour] = colours;
  const colourRows =
    colour && themes.length
      ? themes.map((theme) => ({ id: valueIdOf(colour, theme), title: wordsOf(theme), values: { [colour]: theme } }))
      : [{ id: REST_ROW, title: '', values: {} }];
  const free = lists.filter(([key]) => !flagOf(key));
  const moving = free.filter(([, { movesColour }]) => movesColour);
  const mainLists = moving.length ? moving : free.slice(0, 1);
  const mains = mainLists.flatMap(([key, { values: choices }]) =>
    choices.map((value) => {
      const values = { [key]: value };

      return {
        key,
        title: wordsOf(value),
        values,
        rows: colourRows.map((row) => ({ ...row, values: { ...row.values, ...values } })),
      };
    }),
  );

  return {
    inputs,
    lists,
    flags,
    colours,
    flagOf,
    valueIdOf,
    colourRows,
    mainKeys: mainLists.map(([key]) => key),
    mains,
  };
};

export const valuesOfKind = (kind) => {
  const own = sdkClasses().find(({ name }) => name === kind);
  const inputs = Object.entries(own?.inputs ?? {}).filter(([, { creationOnly, theme }]) => !creationOnly && !theme);
  const flags = inputs.filter(([, { type }]) => type === 'boolean').map(([key]) => key);
  const flagOf = (key) => flags.find((flag) => key.startsWith(flag) && /^\p{Lu}/u.test(key.slice(flag.length)));

  return inputs.flatMap(([key, { type, values, open }]) => {
    const choices = type === 'boolean' ? [true] : open ? [] : (values ?? []);

    return choices.map((value) => ({
      key,
      id: rowIdOf({ [key]: value }),
      values: { [key]: value, ...(type !== 'boolean' && flagOf(key) && { [flagOf(key)]: true }) },
    }));
  });
};

const STAND_IN_ENTRIES = {
  'ValidationError.WithOptionalFieldTree': (text) => ({ kind: 'stand-in', message: text }),
};

export const standInListsOf = (kind) =>
  Object.fromEntries(
    Object.entries(sdkClasses().find(({ name }) => name === kind)?.inputs ?? {}).flatMap(([key, { type }]) => {
      const entryOf = STAND_IN_ENTRIES[/^(?:readonly )?(.+)\[\]$/u.exec(type)?.[1]];

      return entryOf ? [[key, [entryOf(nameOf(kind))]]] : [];
    }),
  );

const drawingsOfUse = (kind, { use, themes, defaultTheme, prefix }) => {
  if (!use)
    return [{ name: nameOf(kind), kind, inputs: startsOf(kind), html: `<div data-drawing>${NOT_DRAWN}</div>\n` }];
  const starts = { ...startsOf(kind), ...use.given };
  const { inputs, flags, colours, mainKeys, mains } = inputsOf(kind, { tag: use.tag, themes, defaultTheme, starts });
  const drawnWith = (title, shows, lines, values = {}) => ({
    name: titleOf(kind, { prefix, title }),
    kind,
    shows,
    inputs: { ...starts, ...shownOf(values) },
    given: use.given,
    source: use.source,
    cssFor: use.cssFor,
    html: [
      '<div data-drawing>',
      use.opening,
      ...lines,
      pairRowsOf(use.markupWith(values)),
      use.closing,
      '</div>\n',
    ].join('\n'),
  });
  const whenOf = (when) => (when ? ` data-use-when="${when}"` : '');
  const rowOf = (row, _, rows) =>
    `<div data-use-row="${idOf(row)}"${whenOf(row.when)}>${rows.length > 1 ? `<div data-use-title>${escaped(row.title)}</div>` : ''}${use.markupWith(row.values, row)}</div>`;
  const cellOf = (values, when) => `<div data-use-cell${whenOf(when)}>${use.markupWith(values)}</div>`;
  const columnsOf = (keys) => [
    { title: REST, values: {} },
    ...BROWSER_COLUMNS,
    ...keys.map((key) => ({ title: wordsOf(key), values: { [key]: true } })),
  ];
  const openRows = use.openKey
    ? [{ id: rowIdOf({ [use.openKey]: true }), title: wordsOf(use.openKey), values: {}, isOpened: true }]
    : [];
  const tableOfUse = (key, rows) =>
    tableOf({
      columns: columnsOf(flags.filter((flag) => flag !== key && isControlState(flag))),
      rows,
      cellOf,
      isUse: true,
      hasTitles: hasNamedRow(rows),
    });
  const paired = colours.length && themes.length > 1 ? mains : [];
  const inPairs = paired.length ? [...mainKeys, colours[0]] : [];

  return [
    drawnWith(flags.length ? 'States' : '', { input: '', along: 'row' }, [...columnsOf(flags), ...openRows].map(rowOf)),
    ...paired.map(({ key, title, values, rows }) =>
      drawnWith(title, { input: key, along: 'drawing' }, [tableOfUse(key, rows)], values),
    ),
    ...inputs.flatMap(([key, { values, open, theme }]) => {
      const choices = theme ? themes : open ? [] : (values ?? []);
      const rows = choices.map((value) => ({ title: wordsOf(value), values: { [key]: value } }));

      return rows.length && !inPairs.includes(key)
        ? [drawnWith(wordsOf(key), { input: key, along: 'line' }, [tableOfUse(key, rows)])]
        : [];
    }),
  ];
};

const drawingsOfKind = (kind, { sample, themes, defaultTheme, prefix }) => {
  const { element, text, isBound, markupWith, reading } = sample;
  const own = sdkClasses().find(({ name }) => name === kind);
  const behaviours = [
    ...sdkClassesOn(element),
    ...sdkClasses().filter(({ part, name }) => part === own.part && name.endsWith('Directive')),
  ];
  const starts = startsOf(kind);
  const { lists, flags, colours, flagOf, valueIdOf, colourRows, mainKeys, mains } = inputsOf(kind, {
    tag: element.name,
    themes,
    defaultTheme,
    starts,
  });
  const states = flags.filter((key) => behaviours.some((one) => one.name !== kind && key in one.inputs));
  const name = nameOf(kind);
  const label = text || (isBound ? name : '');
  const hostAttributes = element.attributes
    .filter(
      ({ name: key }) =>
        key === 'type' || key === 'href' || (!(key in own.inputs) && own.selector.includes(`[${key}]`)),
    )
    .map(({ name: key, value }) => (value ? `${key}="${escaped(value)}"` : key));
  const cellOf = (values, when, mark) => {
    const attributes = [
      ...(mark ? [mark] : []),
      ...hostAttributes,
      ...(label ? [] : [`aria-label="${name}"`]),
      ...Object.entries(values).map(attributeOf),
      ...(when ? [`data-when="${when}"`] : []),
    ].join(' ');

    return `<${element.name} ${attributes}>${markupWith(label)}</${element.name}>`;
  };
  const drawingOf = (title, { columns, rows, shows, values = {} }) => ({
    name: titleOf(kind, { prefix, title }),
    kind,
    shows,
    inputs: { ...starts, ...shownOf(values) },
    source: reading?.source,
    html: [
      '<div data-drawing>',
      ...(reading ? [reading.opening] : []),
      tableOf({ columns, rows, cellOf, hasTitles: hasNamedRow(rows) }),
      pairRowsOf(cellOf((rows.find(({ id }) => id === REST_ROW) ?? rows[0]).values, undefined, 'data-use')),
      ...(reading ? [reading.closing] : []),
      '</div>\n',
    ].join('\n'),
  });

  const columns = [
    { title: REST },
    ...(OPERABLE.includes(element.name) ? BROWSER_COLUMNS : []),
    ...states.map((key) => ({ title: wordsOf(key), values: { [key]: true } })),
  ];
  const main = mains.length
    ? mains.map(({ key, title, values, rows }) =>
        drawingOf(title, { columns, rows, values, shows: { input: key, along: 'drawing' } }),
      )
    : [drawingOf('', { columns, rows: colourRows, shows: { input: colours[0] ?? '', along: 'line' } })];
  const asColumns = (key, values) =>
    values.map((value) => ({
      id: valueIdOf(key, value),
      title: typeof value === 'boolean' ? (value ? 'An' : 'Aus') : wordsOf(value),
      values: { [key]: value, ...(flagOf(key) && { [flagOf(key)]: true }) },
    }));
  const further = [
    ...lists.filter(([key]) => !mainKeys.includes(key)).map(([key, { values }]) => [key, values]),
    ...(themes.length ? colours.slice(1).map((key) => [key, themes]) : []),
    ...flags.filter((key) => !states.includes(key)).map((key) => [key, [false, true]]),
  ].map(([key, values]) =>
    drawingOf(wordsOf(key), {
      columns: asColumns(key, values),
      rows: [{ id: REST_ROW, title: '', values: {} }],
      shows: { input: key, along: 'column' },
    }),
  );

  return [...main, ...further];
};

/** The distinct uses of a component in the order of the pages, each with a name that holds while its markup does. */
function* usesOf(kind, places, folder, options) {
  const seen = new Set();
  const isNew = (key) => !seen.has(key) && !!seen.add(key);
  for (const sample of samplesOf(kind, places, folder)) {
    const key = buildOf(sample);
    if (isNew(key)) yield { key, drawings: () => drawingsOfKind(kind, { ...options, sample }) };
  }
  if (seen.size) return;
  for (const place of places
    .filter((one) => one.kind === kind && one.markup && one.path)
    .sort((a, b) => !!a.isInSdk - !!b.isInSdk)) {
    const use = useOf(place, folder);
    const key = use?.markupWith({}).replace(/>[^<]+/gu, '>');
    if (use && isNew(key)) yield { key, drawings: () => drawingsOfUse(kind, { ...options, use }) };
  }
  if (!seen.size)
    yield { key: '', drawings: () => drawingsOfUse(kind, { ...options, use: knownUseOf(kind, places, folder) }) };
}

const optionsOf = (places, themes, defaultTheme) => ({
  themes,
  defaultTheme,
  prefix: new Set(places.map(({ kind }) => kind)).size > 1,
});

/** `pickOf` names the use for an input of a component; without one, or when that use is gone, its first use stands. */
export const sdkDrawingsOf = (places, themes, folder, defaultTheme, pickOf = () => undefined) =>
  [...new Set(places.map(({ kind }) => kind))].sort().flatMap((kind) => {
    const uses = () => usesOf(kind, places, folder, optionsOf(places, themes, defaultTheme));
    const [first] = uses().take(1);

    return first.drawings().map((drawing) => {
      const pick = pickOf(kind, drawing.shows?.input);
      if (pick === undefined || pick === first.key) return drawing;

      return (
        uses()
          .find(({ key }) => key === pick)
          ?.drawings()
          .find(({ name }) => name === drawing.name) ?? drawing
      );
    });
  });

/** The least room for the names added to a title. The rules below keep it out of the width of the uses. */
const NAMES_WIDTH = 240;

const TITLE_SIZE = `var(${TITLE_SIZE_PROPERTY}, ${TITLE_SIZE_MIN}px)`;

/** `isInPlace` is for the part of a page the table stands in: its host keeps the width the page gives it. */
export const tableCss = ({
  isInPlace = false,
} = {}) => `${isInPlace ? '' : ':host, '}[data-drawing] { display: block; width: max-content; }
[data-drawing] { padding: 24px; }
:where([data-drawing]) table { border-collapse: separate; border-spacing: 16px 12px; margin: -12px -16px; }
:where([data-drawing]) th { max-width: 12em; font-size: ${TITLE_SIZE}; font-weight: 400; text-align: start; overflow-wrap: anywhere; text-wrap: balance; opacity: 0.7; }
:where([data-drawing]) th[scope="col"] { max-width: 10em; vertical-align: bottom; }
:where([data-drawing]) td { white-space: nowrap; }
[data-use-table] { border-spacing: 24px; margin: -24px; }
[data-use-table] td { vertical-align: top; white-space: inherit; }
[data-use-table] > tr:not(:has(> th:not([data-use-column="rest"], [data-use-idle], [data-use-left]))):not([data-use-line]) { display: none; }
[data-use-cell-title] { display: none; }
table[data-use-stacked] { display: grid; width: max-content; gap: 24px; margin: 0; }
[data-use-stacked] > tbody { display: grid; gap: 24px; }
:is([data-use-stacked], [data-use-stacked] > tbody) > tr:not([data-use-line]),
:is([data-use-stacked], [data-use-stacked] > tbody) > tr > th,
:is([data-use-stacked], [data-use-stacked] > tbody) > tr > td:has(> :is([data-use-idle], [data-use-left])) { display: none; }
:is([data-use-stacked], [data-use-stacked] > tbody) > tr[data-use-line]:not([data-use-left]) { display: grid; justify-items: start; gap: 24px; }
:is([data-use-stacked], [data-use-stacked] > tbody) > tr > td:not([data-use-left], [data-use-idle], :has(> :is([data-use-idle], [data-use-left]))) { display: block; }
:is([data-use-stacked], [data-use-stacked] > tbody) > tr > td > [data-use-cell-title] { display: block; width: 0; min-width: 100%; margin-bottom: 8px; font-size: ${TITLE_SIZE}; white-space: normal; overflow-wrap: anywhere; opacity: 0.7; }
[data-use-row], [data-use-cell] { display: flow-root; box-sizing: content-box; width: max-content; }
[data-use-row]:not([data-use-left]) ~ [data-use-row] { margin-top: 24px; }
table ~ [data-use-row] { margin-top: 24px; }
[data-use-title] { margin-bottom: 8px; font-size: ${TITLE_SIZE}; opacity: 0.7; }
[data-use-idle], [data-use-row]:first-child:not(:has(~ [data-use-row]:not([data-use-idle]))) > [data-use-title]:not([data-use-also]) { display: none; }
[data-use-left] { display: none !important; }
[data-drawing]:is([data-use-also], :has([data-use-also])) { box-sizing: content-box; min-width: ${NAMES_WIDTH}px; }
[data-drawing-ground] { position: relative; isolation: isolate; }
[data-drawing-ground]::after { content: '' !important; display: block !important; position: absolute !important; inset: var(--studio-ground-inset) !important; z-index: -1 !important; box-sizing: border-box !important; width: auto !important; height: auto !important; margin: 0 !important; border: 0 !important; background: var(--studio-ground) !important; pointer-events: none; }
[data-name-look] { background-image: var(--studio-name-veil, none) !important; opacity: var(--studio-name-opacity) !important; -webkit-text-fill-color: var(--studio-name-ink) !important; }
[data-name-look][data-use-also]::after { background-image: inherit; }
[data-use-title][data-use-also]::after { content: attr(data-use-also); display: block; width: ${NAMES_WIDTH}px; min-width: 100%; margin-inline-end: -${NAMES_WIDTH}px; white-space: pre-line; overflow-wrap: anywhere; }
[data-drawing][data-use-also]::before { content: attr(data-use-also); display: block; width: 0; min-width: 100%; margin-bottom: 16px; font-size: ${TITLE_SIZE}; white-space: pre-line; overflow-wrap: anywhere; opacity: 0.7; }
[data-drawing][data-note-look]::before { background-image: var(--studio-note-veil, none); opacity: var(--studio-note-opacity); -webkit-text-fill-color: var(--studio-note-ink); }
`;

const STYLE = `${AROUND_CSS}${tableCss()}`;

const colorThemesIn = (folder) => {
  const file = join(folder, THEMES_FILE);

  return existsSync(file) ? themesIn(readFileSync(file, 'utf8')).colorThemes : [];
};

const writeChanged = (file, text) => {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
};

const removeOthers = (dir, kept) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) if (!kept.has(name)) rmSync(join(dir, name), { recursive: true });
};

const picks = new Map();
const pickKeyOf = (folder, kind, input) => `${basename(folder)}|${kind}|${input}`;

/** Takes the use `key` for the drawings of `input`, null for the first one. */
export const pickUse = (folder, { kind, input }, key) => {
  const at = pickKeyOf(folder, kind, input);
  if (key === null) picks.delete(at);
  else picks.set(at, key);
};

export const pickedUseOf = (folder, { kind, input }) => picks.get(pickKeyOf(folder, kind, input));

const drawingSetOf = (folder) => {
  const colorThemes = colorThemesIn(folder);

  return {
    themes: colorThemes.map(({ name }) => name),
    defaultTheme: colorThemes.find(({ isDefault }) => isDefault)?.name,
    bausteine: bausteineIn(folder, basename(folder)),
  };
};

const writeDrawing = (folder, { partDir, id, drawn, bausteine }) => {
  const { html, source, cssFor } = drawn;
  const dir = join(folder, SDK_DRAWINGS_DIR, partDir, id);
  mkdirSync(dir, { recursive: true });
  writeChanged(join(dir, `${id}.html`), html);
  writeChanged(join(dir, `${id}.css`), `${cssFor?.(relative(folder, dir)) ?? ''}${STYLE}`);
  const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
  const { error } = scaffoldDesignComponent(dir, ['sdk', partDir, id], {
    root: folder,
    files,
    bausteine,
    body: source ?? 'export class Leer {}\n',
    isCheckedWithPage: !!source,
  });

  return {
    file: join(dir, files.source),
    error: error ?? missingBausteineIn(html, files.template, bausteine).join('\n'),
  };
};

/** The names of the distinct uses of `kind` in `places`, the first one drawn without a pick. */
export const useKeysOf = (folder, { kind, places }) => {
  const { themes, defaultTheme } = drawingSetOf(folder);

  return [...usesOf(kind, places, folder, optionsOf(places, themes, defaultTheme))].map(({ key }) => key);
};

/** Writes `drawings` of `part` once more with the use `key` under ids that end in `mark`; `remove` takes the files away. Null when one of them cannot be drawn with it. */
export const drawWithUse = (folder, { part, places, drawings, key, mark }) => {
  const { themes, defaultTheme, bausteine } = drawingSetOf(folder);
  const partDir = part.id.replaceAll('/', '-');
  const drawn = sdkDrawingsOf(places, themes, folder, defaultTheme, () => key);
  const tried = drawings.map((drawing) => {
    const id = `${drawing.id}-${mark}`;
    const { file, error } = writeDrawing(folder, {
      partDir,
      id,
      drawn: drawn.find(({ name }) => name === drawing.name),
      bausteine,
    });

    return {
      ...drawing,
      id,
      name: id,
      file: join(dirname(dirname(drawing.file)), id, basename(file)),
      ...(error && { error }),
    };
  });
  const remove = () => {
    for (const { id } of tried) rmSync(join(folder, SDK_DRAWINGS_DIR, partDir, id), { recursive: true, force: true });
  };
  if (!tried.some(({ error }) => error)) return { drawings: tried, remove };
  remove();

  return null;
};

/** Gives `parts`, the SDK parts of all pages of the product `folder`, their drawings and removes all others. `isPartial` keeps those: a page that could not be read may use them. */
export const drawSdkPartsIn = (folder, parts, { isPartial = false } = {}) => {
  const all = join(folder, SDK_DRAWINGS_DIR);
  const keptParts = new Set();
  const { themes, defaultTheme, bausteine } = drawingSetOf(folder);
  for (const [partId, same] of Map.groupBy(parts, ({ id }) => id)) {
    const drawn = sdkDrawingsOf(
      same.flatMap(({ places }) => places),
      themes,
      folder,
      defaultTheme,
      (kind, input) => pickedUseOf(folder, { kind, input }),
    );
    const ids = drawingIdsOf(drawn.map(({ name }) => name));
    const partDir = partId.replaceAll('/', '-');
    if (!isPartial) removeOthers(join(all, partDir), new Set(ids));
    if (drawn.length) keptParts.add(partDir);
    const drawings = drawn.map((one, index) => {
      const { name, kind, inputs, shows } = one;
      const id = ids[index];
      const { file, error } = writeDrawing(folder, { partDir, id, drawn: one, bausteine });

      return { id, name, file, kind, inputs, shows, ...(error && { error }) };
    });
    if (!drawings.length) continue;
    const inputStarts = Object.fromEntries(
      drawn.toReversed().map(({ kind, given }) => [kind, { ...startsOf(kind), ...given }]),
    );
    for (const part of same) Object.assign(part, { drawings, inputStarts });
  }
  if (!isPartial) removeOthers(all, keptParts);
};
