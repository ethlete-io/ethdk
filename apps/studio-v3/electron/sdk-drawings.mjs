import {
  DomElementSchemaRegistry,
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstText,
} from '@angular/compiler';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scaffoldDesignComponent } from './design-component.mjs';
import { drawingIdsOf } from './drawings-file.mjs';
import { SDK_DRAWINGS_DIR } from './page-files.mjs';
import { themesIn, THEMES_FILE } from './product-themes.mjs';
import { sdkClasses, sdkClassesOn, sdkPartsOn } from './sdk-hosts.mjs';

const OPERABLE = ['a', 'button', 'input', 'select', 'summary', 'textarea'];
const BROWSER_STATES = { Hover: ':hover', Focus: ':focus-visible', Active: ':active' };
const REST = 'Default';
const registry = new DomElementSchemaRegistry();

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

  return {
    text: pieces
      .map(({ text }) => text)
      .filter(Boolean)
      .join(' '),
    isBound,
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

const drawingsOfKind = (kind, { sample, themes, prefix }) => {
  const { element, text, isBound, icons } = sample;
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

    return `<${element.name} ${attributes}>${icons.join('')}${escaped(label)}</${element.name}>`;
  };
  const tableOf = (columns, rows) =>
    [
      '<table>',
      ...(columns.length > 1
        ? [
            `<tr>${rows.length > 1 ? '<td></td>' : ''}${columns.map(({ title }) => `<th scope="col">${title}</th>`).join('')}</tr>`,
          ]
        : []),
      ...rows.map(
        ({ title, values }) =>
          `<tr>${rows.length > 1 ? `<th scope="row">${escaped(title)}</th>` : ''}${columns
            .map((column) => `<td>${cellOf({ ...values, ...column.values }, column.when)}</td>`)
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
    themes.map((theme) => ({ title: wordsOf(theme), values: { ...values, [key]: theme } }));
  const rows = colour && themes.length ? colourRows(colour) : [{ title: '', values: {} }];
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
      title: typeof value === 'boolean' ? (value ? 'An' : 'Aus') : wordsOf(value),
      values: { [key]: value, ...(flagOf(key) && { [flagOf(key)]: true }) },
    }));
  const further = [
    ...lists.filter((one) => one !== mainList).map(([key, { values }]) => [key, values]),
    ...(themes.length ? furtherColours.map((key) => [key, themes]) : []),
    ...flags.filter((key) => !states.includes(key)).map((key) => [key, [false, true]]),
  ].map(([key, values]) =>
    drawingOf(wordsOf(key), { columns: asColumns(key, values), rows: [{ title: '', values: {} }] }),
  );

  return [...main, ...further];
};

export const sdkDrawingsOf = (places, themes) => {
  const kinds = [...new Set(places.map(({ kind }) => kind))].sort();
  const samples = kinds.map((kind) => sampleOf(kind, places));
  if (samples.includes(null)) return [];

  return kinds.flatMap((kind, index) =>
    drawingsOfKind(kind, { sample: samples[index], themes, prefix: kinds.length > 1 }),
  );
};

const STYLE = `:host, [data-drawing] { display: block; width: max-content; }
[data-drawing] { padding: 24px; }
table { border-collapse: separate; border-spacing: 16px 12px; margin: -12px -16px; }
th { font-size: 12px; font-weight: 400; text-align: start; white-space: nowrap; opacity: 0.7; }
td { white-space: nowrap; }
`;

const themeNamesIn = (folder) => {
  const file = join(folder, THEMES_FILE);

  return existsSync(file) ? themesIn(readFileSync(file, 'utf8')).colorThemes.map(({ name }) => name) : [];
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
  const themes = themeNamesIn(folder);
  for (const [partId, same] of Map.groupBy(parts, ({ id }) => id)) {
    const drawn = sdkDrawingsOf(
      same.flatMap(({ places }) => places),
      themes,
    );
    const ids = drawingIdsOf(drawn.map(({ name }) => name));
    const partDir = partId.replaceAll('/', '-');
    if (!isPartial) removeOthers(join(all, partDir), new Set(ids));
    if (drawn.length) keptParts.add(partDir);
    const drawings = drawn.map(({ name, html, kind, inputs }, index) => {
      const id = ids[index];
      const dir = join(folder, SDK_DRAWINGS_DIR, partDir, id);
      mkdirSync(dir, { recursive: true });
      writeChanged(join(dir, `${id}.html`), html);
      writeChanged(join(dir, `${id}.css`), STYLE);
      const files = { template: `${id}.html`, style: `${id}.css`, source: `${id}.component.ts`, free: false };
      const { error } = scaffoldDesignComponent(dir, ['sdk', partDir, id], { root: folder, files });

      return { id, name, file: join(dir, files.source), kind, inputs, ...(error && { error }) };
    });
    if (!drawings.length) continue;
    const inputStarts = Object.fromEntries(drawings.map(({ kind }) => [kind, startsOf(kind)]));
    for (const part of same) Object.assign(part, { drawings, inputStarts });
  }
  if (!isPartial) removeOthers(all, keptParts);
};
