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
import { bausteineIn } from './bausteine.mjs';
import { scaffoldDesignComponent } from './design-component.mjs';
import { drawingIdsOf } from './drawings-file.mjs';
import { AROUND_CSS } from './own-drawing.mjs';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { themesIn, THEMES_FILE } from './product-themes.mjs';
import { sdkClasses, sdkClassesOn, sdkPartIdsOn, sdkPartsOn } from './sdk-hosts.mjs';

const OPERABLE = ['a', 'button', 'input', 'select', 'summary', 'textarea'];
const BROWSER_STATES = { Hover: ':hover', Focus: ':focus-visible', Active: ':hover:active' };
/** The title of a component as it stands without a value or state of its own. */
export const REST = 'Default';
/** The id of the row or column all others beside it are compared with. */
export const REST_ROW = 'rest';
const registry = new DomElementSchemaRegistry();
const CONTROLS = ['button', 'input', 'select', 'textarea'];

/** Whether each control of the browser can be in the state `key` and a plain element cannot. */
const isControlState = (key) =>
  CONTROLS.every((tag) => registry.hasProperty(tag, key, [])) && !registry.hasProperty('div', key, []);

const wordsOf = (key) => {
  const words = key.replace(/([\p{Ll}\d])(\p{Lu})/gu, (_, before, after) => `${before} ${after.toLowerCase()}`);

  return words.charAt(0).toUpperCase() + words.slice(1);
};

const escaped = (text) => text.replace(/[&<>"{}@]/gu, (char) => `&#${char.codePointAt(0)};`);

const contentOf = (element, markup) => {
  const pieces = element.children.map((child) => {
    if (child instanceof TmplAstText) return { text: child.value.trim() };
    if (child instanceof TmplAstBoundText) return { text: '' };
    const isPlain =
      child instanceof TmplAstElement &&
      !child.inputs.length &&
      !child.outputs.length &&
      !child.children.length &&
      !sdkPartsOn(child).parts.some(({ kind }) => sdkClasses().find(({ name }) => name === kind)?.holdsContent);

    return isPlain ? { icon: markup.slice(child.sourceSpan.start.offset, child.sourceSpan.end.offset) } : null;
  });
  if (pieces.includes(null)) return null;
  const isBound = element.children.some((child) => child instanceof TmplAstBoundText);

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
    icons: pieces.flatMap(({ icon }) => icon ?? []),
  };
};

const sampleOf = (kind, places) =>
  places
    .filter((place) => place.kind === kind && place.markup && !place.isInSdk)
    .flatMap(({ markup }) => {
      const [element] = parseTemplate(markup, 'use.html').nodes;
      const content = element instanceof TmplAstElement ? contentOf(element, markup) : null;

      return content && (content.text || content.isBound || content.icons.length) ? [{ element, ...content }] : [];
    })
    .sort((a, b) => !!b.text - !!a.text || b.icons.length - a.icons.length)[0] ?? null;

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

const openingOf = (steps) =>
  steps
    .map((node) =>
      node instanceof TmplAstForLoopBlock
        ? `@for (${node.item.name} of (${node.expression.source}).slice(0, 1); track $index) {`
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
  const root = holder ?? element;
  const outer = holder ? around.slice(0, around.indexOf(holder)) : around;
  if (outer.some((node) => node.variables?.length || node.expressionAlias)) return null;
  const { start, end } = root.sourceSpan;
  const steps = stepsBefore([...outer.filter(isLoop), ...lets], start.offset);
  const opening = openingOf(steps);
  const closing = '}'.repeat(steps.filter(isLoop).length);
  const markup = page.slice(start.offset, end.offset);
  const origin = originOf(place.path, opening + markup, folder);
  if (!origin) return null;
  const shells = shellsOf(place.path, folder, outer).map(shellTagOf);

  return {
    opening: `${origin.opening}\n${origin.filled(opening)}`,
    closing: closing + origin.closing,
    source: origin.source,
    given: givenTo(place.kind, element),
    cssFor: (dir) => place.path.map((one, at) => cssOf(one.file, { folder, dir, at })).join('\n'),
    markupWith: (values) => {
      const at = element.sourceSpan.start.offset + 1 + element.name.length;
      const written = [...element.attributes, ...element.inputs, ...element.outputs]
        .filter(({ name }) => name in values || (name.endsWith('Change') && name.slice(0, -6) in values))
        .map(({ sourceSpan }) => ({ from: sourceSpan.start.offset, to: sourceSpan.end.offset, text: '' }));
      const added = Object.entries(values)
        .map((entry) => ` ${attributeOf(entry)}`)
        .join('');
      const shellAt = start.offset + 1 + root.name.length;
      const shell =
        holder && isOpener(holder) && holdsTrigger(holder)
          ? [{ from: shellAt, to: shellAt, text: ' data-use-around' }]
          : [];
      const cuts = new Map(
        [{ from: at, to: at, text: ` data-use${added}` }, ...written, ...shell].map((one) => [one.from, one]),
      );

      const next = [...cuts.values()]
        .sort((a, b) => b.from - a.from)
        .reduce(
          (text, { from, to, text: added }) =>
            text.slice(0, from - start.offset) + added + text.slice(to - start.offset),
          markup,
        );

      return [...shells.map(([open]) => open), origin.filled(next), ...shells.map(([, close]) => close).reverse()].join(
        '',
      );
    },
  };
};

/** A use from its tag alone, with its plain attributes and text; null when that leaves a required input or the content empty. */
const knownUseOf = (kind, places) => {
  const own = sdkClasses().find(({ name }) => name === kind);
  for (const { markup } of places.filter((place) => place.kind === kind && place.markup)) {
    const [element] = parseTemplate(markup, 'use.html').nodes;
    if (!(element instanceof TmplAstElement)) continue;
    const given = element.attributes.map(({ name }) => name);
    if (Object.entries(own.inputs).some(([key, { required }]) => required && !given.includes(key))) continue;
    const text = contentOf(element, markup)?.text ?? '';
    if (own.holdsContent && !text) continue;

    return {
      opening: '',
      closing: '',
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

const rowIdOf = (values, when) =>
  when ??
  (Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ') ||
    REST_ROW);

const drawingsOfUse = (kind, { use, themes, prefix }) => {
  const { inputs } = sdkClasses().find(({ name }) => name === kind);
  const open = Object.entries(inputs).filter(([, { creationOnly }]) => !creationOnly);
  const flags = open.filter(([, { type, default: start }]) => type === 'boolean' && start !== true);
  const name = wordsOf(kind.replace(/Component$/u, ''));
  if (!use) return [{ name, kind, inputs: startsOf(kind), html: `<div data-drawing>${NOT_DRAWN}</div>\n` }];
  const drawnWith = (title, lines) => ({
    name: [prefix && name, title].filter(Boolean).join(' · ') || name,
    kind,
    inputs: { ...startsOf(kind), ...use.given },
    given: use.given,
    source: use.source,
    cssFor: use.cssFor,
    html: ['<div data-drawing>', use.opening, ...lines, use.closing, '</div>\n'].join('\n'),
  });
  const whenOf = (when) => (when ? ` data-use-when="${when}"` : '');
  const browserStates = Object.entries(BROWSER_STATES).map(([title, when]) => ({ title, when, values: {} }));
  const rowOf = ({ title, values, when }, _, rows) =>
    `<div data-use-row="${escaped(rowIdOf(values, when))}"${whenOf(when)}>${rows.length > 1 ? `<div data-use-title>${escaped(title)}</div>` : ''}${use.markupWith(values)}</div>`;
  const tableOf = (key, choices) => {
    const columns = [
      { title: REST, values: {} },
      ...browserStates,
      ...flags
        .filter(([flag]) => flag !== key && isControlState(flag))
        .map(([flag]) => ({ title: wordsOf(flag), values: { [flag]: true } })),
    ].map((column) => ({ ...column, id: escaped(rowIdOf(column.values, column.when)) }));
    const hasTitles = choices.length > 1;

    return [
      '<table data-use-table>',
      `<tr>${hasTitles ? '<td></td>' : ''}${columns.map(({ id, title }) => `<th scope="col" data-use-column="${id}">${title}</th>`).join('')}</tr>`,
      ...choices.map(
        (value) =>
          `<tr data-use-line="${escaped(rowIdOf({ [key]: value }))}">${hasTitles ? `<th scope="row">${escaped(wordsOf(value))}</th>` : ''}${columns
            .map(
              ({ id, values, when }) =>
                `<td data-use-column="${id}"><div data-use-cell${whenOf(when)}>${use.markupWith({ [key]: value, ...values })}</div></td>`,
            )
            .join('')}</tr>`,
      ),
      '</table>',
    ];
  };

  return [
    drawnWith(
      flags.length ? 'States' : '',
      [
        { title: REST, values: {} },
        ...browserStates,
        ...flags.map(([key]) => ({ title: wordsOf(key), values: { [key]: true } })),
      ].map(rowOf),
    ),
    ...open.flatMap(([key, { values, open: isOpen, theme }]) => {
      const choices = theme ? themes : isOpen ? [] : (values ?? []);

      return choices.length ? [drawnWith(wordsOf(key), tableOf(key, choices))] : [];
    }),
  ];
};

const drawingsOfKind = (kind, { sample, themes, defaultTheme, prefix }) => {
  const { element, text, isBound, markupWith } = sample;
  const own = sdkClasses().find(({ name }) => name === kind);
  const inputs = Object.entries(own.inputs).filter(([, { creationOnly }]) => !creationOnly);
  const behaviours = [
    ...sdkClassesOn(element),
    ...sdkClasses().filter(({ part, name }) => part === own.part && name.endsWith('Directive')),
  ];
  const lists = inputs.filter(
    ([key, { values, open }]) => values && !open && !registry.hasProperty(element.name, key, []),
  );
  const flags = inputs
    .filter(([, { type, default: start }]) => type === 'boolean' && start !== true)
    .map(([key]) => key);
  const states = flags.filter((key) => behaviours.some((one) => one.name !== kind && key in one.inputs));
  const colours = inputs.filter(([, { theme }]) => theme).map(([key]) => key);
  const starts = startsOf(kind);
  const flagOf = (key) => flags.find((flag) => key.startsWith(flag) && /^\p{Lu}/u.test(key.slice(flag.length)));
  const name = wordsOf(kind.replace(/Component$/u, ''));
  const label = text || (isBound ? name : '');
  const hostAttributes = element.attributes
    .filter(
      ({ name: key }) =>
        key === 'type' || key === 'href' || (!(key in own.inputs) && own.selector.includes(`[${key}]`)),
    )
    .map(({ name: key, value }) => (value ? `${key}="${escaped(value)}"` : key));
  const cellOf = (values, when) => {
    const attributes = [
      ...hostAttributes,
      ...(label ? [] : [`aria-label="${name}"`]),
      ...Object.entries(values).map(attributeOf),
      ...(when ? [`data-when="${when}"`] : []),
    ].join(' ');

    return `<${element.name} ${attributes}>${markupWith(label)}</${element.name}>`;
  };
  const restOf = (key) =>
    starts[key]?.value ?? (own.inputs[key].theme && own.inputs[key].unset ? defaultTheme : undefined);
  const valueIdOf = (key, value) => (value === restOf(key) ? REST_ROW : rowIdOf({ [key]: value }));
  const idOf = ({ id, values = {}, when }) => escaped(id ?? rowIdOf(values, when));
  const tableOf = (columns, rows) =>
    [
      '<table>',
      ...(columns.length > 1
        ? [
            `<tr>${rows.length > 1 ? '<td></td>' : ''}${columns.map((column) => `<th scope="col" data-use-column="${idOf(column)}">${column.title}</th>`).join('')}</tr>`,
          ]
        : []),
      ...rows.map(
        ({ title, values, id }) =>
          `<tr data-use-line="${escaped(id)}">${rows.length > 1 ? `<th scope="row">${escaped(title)}</th>` : ''}${columns
            .map(
              (column) =>
                `<td data-use-column="${idOf(column)}">${cellOf({ ...values, ...column.values }, column.when)}</td>`,
            )
            .join('')}</tr>`,
      ),
      '</table>',
    ].join('\n');
  const drawingOf = (title, { columns, rows, values = {} }) => ({
    name: [prefix && name, title].filter(Boolean).join(' · ') || name,
    kind,
    inputs: { ...starts, ...shownOf(values) },
    html: `<div data-drawing>\n${tableOf(columns, rows)}\n</div>\n`,
  });

  const columns = [
    { title: REST },
    ...(OPERABLE.includes(element.name)
      ? Object.entries(BROWSER_STATES).map(([title, when]) => ({ title, when }))
      : []),
    ...states.map((key) => ({ title: wordsOf(key), values: { [key]: true } })),
  ];
  const [colour, ...furtherColours] = colours;
  const colourRows = (key, values = {}) =>
    themes.map((theme) => ({ id: valueIdOf(key, theme), title: wordsOf(theme), values: { ...values, [key]: theme } }));
  const rows = colour && themes.length ? colourRows(colour) : [{ id: REST_ROW, title: '', values: {} }];
  const mainList = lists.find(([key]) => !flagOf(key));
  const main = mainList
    ? mainList[1].values.map((value) => {
        const values = { [mainList[0]]: value };

        return drawingOf(wordsOf(value), {
          columns,
          values,
          rows: rows.map((row) => ({ ...row, values: { ...row.values, ...values } })),
        });
      })
    : [drawingOf('', { columns, rows })];
  const asColumns = (key, values) =>
    values.map((value) => ({
      id: valueIdOf(key, value),
      title: typeof value === 'boolean' ? (value ? 'An' : 'Aus') : wordsOf(value),
      values: { [key]: value, ...(flagOf(key) && { [flagOf(key)]: true }) },
    }));
  const further = [
    ...lists.filter((one) => one !== mainList).map(([key, { values }]) => [key, values]),
    ...(themes.length ? furtherColours.map((key) => [key, themes]) : []),
    ...flags.filter((key) => !states.includes(key)).map((key) => [key, [false, true]]),
  ].map(([key, values]) =>
    drawingOf(wordsOf(key), { columns: asColumns(key, values), rows: [{ id: REST_ROW, title: '', values: {} }] }),
  );

  return [...main, ...further];
};

export const sdkDrawingsOf = (places, themes, folder, defaultTheme) => {
  const kinds = [...new Set(places.map(({ kind }) => kind))].sort();
  const samples = kinds.map((kind) => sampleOf(kind, places));
  const prefix = kinds.length > 1;

  return kinds.flatMap((kind, index) => {
    if (samples[index]) return drawingsOfKind(kind, { sample: samples[index], themes, defaultTheme, prefix });
    const use = places
      .filter((place) => place.kind === kind && place.markup && place.path)
      .sort((a, b) => !!a.isInSdk - !!b.isInSdk)
      .values()
      .map((place) => useOf(place, folder))
      .find(Boolean);

    return drawingsOfUse(kind, { use: use ?? knownUseOf(kind, places), themes, prefix });
  });
};

/** The room for the names added to a title. The rules below keep it out of the width of the uses. */
const NAMES_WIDTH = 240;

const STYLE = `${AROUND_CSS}:host, [data-drawing] { display: block; width: max-content; }
[data-drawing] { padding: 24px; }
table { border-collapse: separate; border-spacing: 16px 12px; margin: -12px -16px; }
th { font-size: 12px; font-weight: 400; text-align: start; white-space: nowrap; opacity: 0.7; }
td { white-space: nowrap; }
[data-use-table] { border-spacing: 32px 24px; margin: -24px; }
[data-use-table] td { vertical-align: top; white-space: inherit; }
[data-use-table] tr:not(:has(> th:not([data-use-column="rest"], [data-use-idle]))):not([data-use-line]) { display: none; }
[data-use-row], [data-use-cell] { box-sizing: content-box; width: max-content; }
[data-use-row]:not([data-use-left]) ~ [data-use-row] { margin-top: 24px; }
[data-use-title] { margin-bottom: 8px; font-size: 12px; opacity: 0.7; }
[data-use-idle], [data-use-row]:first-child:not(:has(~ [data-use-row]:not([data-use-idle]))) > [data-use-title]:not([data-use-also]) { display: none; }
[data-use-left] { display: none; }
[data-drawing]:is([data-use-also], :has([data-use-also])) { box-sizing: content-box; min-width: ${NAMES_WIDTH}px; }
[data-use-title][data-use-also]::after { content: attr(data-use-also); display: block; width: ${NAMES_WIDTH}px; margin-inline-end: -${NAMES_WIDTH}px; overflow-wrap: anywhere; }
[data-drawing][data-use-also]::before { content: attr(data-use-also); display: block; width: 0; min-width: 100%; margin-bottom: 16px; font-size: 12px; white-space: pre-line; overflow-wrap: anywhere; opacity: 0.7; }
`;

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

/** Gives `parts`, the SDK parts of all pages of the product `folder`, their drawings and removes all others. `isPartial` keeps those: a page that could not be read may use them. */
export const drawSdkPartsIn = (folder, parts, { isPartial = false } = {}) => {
  const all = join(folder, SDK_DRAWINGS_DIR);
  const keptParts = new Set();
  const colorThemes = colorThemesIn(folder);
  const themes = colorThemes.map(({ name }) => name);
  const defaultTheme = colorThemes.find(({ isDefault }) => isDefault)?.name;
  const bausteine = bausteineIn(folder, basename(folder));
  for (const [partId, same] of Map.groupBy(parts, ({ id }) => id)) {
    const drawn = sdkDrawingsOf(
      same.flatMap(({ places }) => places),
      themes,
      folder,
      defaultTheme,
    );
    const ids = drawingIdsOf(drawn.map(({ name }) => name));
    const partDir = partId.replaceAll('/', '-');
    if (!isPartial) removeOthers(join(all, partDir), new Set(ids));
    if (drawn.length) keptParts.add(partDir);
    const drawings = drawn.map(({ name, html, kind, inputs, source, cssFor }, index) => {
      const id = ids[index];
      const dir = join(folder, SDK_DRAWINGS_DIR, partDir, id);
      mkdirSync(dir, { recursive: true });
      writeChanged(join(dir, `${id}.html`), html);
      writeChanged(join(dir, `${id}.css`), `${cssFor?.(relative(folder, dir)) ?? ''}${STYLE}`);
      const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
      const { error } = scaffoldDesignComponent(dir, ['sdk', partDir, id], {
        root: folder,
        files,
        ...(source && { body: source, bausteine, isCheckedWithPage: true }),
      });

      return { id, name, file: join(dir, files.source), kind, inputs, ...(error && { error }) };
    });
    if (!drawings.length) continue;
    const inputStarts = Object.fromEntries(drawn.map(({ kind, given }) => [kind, { ...startsOf(kind), ...given }]));
    for (const part of same) Object.assign(part, { drawings, inputStarts });
  }
  if (!isPartial) removeOthers(all, keptParts);
};
