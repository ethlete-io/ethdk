import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import ts from 'typescript';
import { SDK_PART_FAMILIES, SDK_PARTS } from '../src/app/sdk-parts.ts';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf, sdkPartInputsSourceOf } from './sdk-part-inputs.mjs';
import { SDK_PART_DOCS_FILE } from './sdk-parts-prompt.mjs';

export const COMPONENT_FILE = fileURLToPath(new URL('../src/app/free-section.component.ts', import.meta.url));
export const IMPORTS_FILE = fileURLToPath(new URL('../src/app/sdk-part-imports.ts', import.meta.url));

const COMPONENTS_DIR = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

const REGIONS = {
  hosts: ['<!-- sdk-part-hosts -->', '<!-- /sdk-part-hosts -->'],
  roles: ['<!-- sdk-part-roles -->', '<!-- /sdk-part-roles -->'],
};

const attrsOf = (attrs = {}) =>
  Object.entries(attrs).map(([name, value]) => (value === '' ? name : `${name}="${value}"`));

const staticAttrsOf = (row) => attrsOf(row.attrs);

const ONLY_BINDING = '[attr.data-only]="node.only ?? null"';

const bindingsOf = (row) => [
  '[attr.data-part-id]="part.id"',
  ONLY_BINDING,
  ...Object.keys(row.inputs).map((name) => `[${name}]="part.inputs.${name}"`),
  '[style]="part.style"',
  ...(row.disables ? ['[disabled]="disabled()"'] : []),
  '[class]="node.className"',
  'etPart',
];

const children = (list, injector = 'inj') =>
  `<ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: ${list}, injector: ${injector} }; injector: ${injector}" />`;

const roleTagOf = (role, bindings) =>
  [role.tag, ...(role.directive ? [role.directive] : []), ...bindings, ...attrsOf(role.attrs)].join(' ');

const inlineRoleOf = (role) => {
  const tag = roleTagOf(role, [
    ...(role.inputs ?? []).map((name) => `[${name}]="part.inputs.${name}"`),
    '[class]="child.className"',
  ]);
  const body = role.each
    ? `@for (item of child.children; track $index) {<${role.each.tag} ${role.each.directive}>\n${children('[item]', 'partHost.injector')}\n</${role.each.tag}>}`
    : children('child.children', 'partHost.injector');

  return `<${tag}>\n${body}\n</${role.tag}>`;
};

export const headlessHostOf = (kind, row) => {
  const { host, roles } = row.headless;
  const inline = Object.entries(roles).filter(([, role]) => role.place === 'host');
  const cases = inline.map(([name, role]) => `@case ('${kind}.${name}') {${inlineRoleOf(role)}}`).join('');
  const bindings = [
    '[attr.data-part-id]="part.id"',
    ONLY_BINDING,
    '[style]="part.style"',
    '[class]="node.className"',
    'data-part-tier="headless"',
    'etPart',
    '#partHost="etPart"',
  ];

  return (
    `<${host.tag} ${host.directive} ${bindings.join(' ')}>\n` +
    `@for (child of node.children; track $index) {@switch (child.roleKey) {${cases}@default {${children('[child]', 'partHost.injector')}}}}\n` +
    `</${host.tag}>`
  );
};

const contentHostOf = (row) =>
  `<${row.host} ${[...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n${children('node.children')}\n</${row.host}>`;

const wrappedOf = (row) => {
  const { tag, directive, label, inner } = row.item;
  const open = [tag, ...(directive ? [directive] : []), ...(label ? [`[${label}]="ITEM_LABEL_OF(item, $index)"`] : [])];
  const body = children('[item]');

  return (
    `<${row.host} ${[...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n` +
    `@for (item of node.children; track $index) {<${open.join(' ')}>${
      inner ? `<${inner.tag} ${inner.directive}>${body}</${inner.tag}>` : body
    }</${tag}>}\n</${row.host}>`
  );
};

const triggerOf = (row) => {
  const { wrapper, button, surface, panel, item, list } = row.trigger;
  const tag = (name, attrs) => [name, ...attrsOf(attrs)].join(' ');
  const links = `@for (link of split.links; track $index) {<${tag('a', { ...item, '[attr.href]': 'LINK_HREF_OF(link)', '(click)': '$event.preventDefault()' })}>${children('link.children')}</a>}`;

  return (
    `<div ${[...attrsOf(wrapper), ...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n` +
    `@let split = TRIGGER_CHILDREN_OF(node.children);\n` +
    `<${tag('button', { ...button, 'et-button': '', type: 'button', tabindex: '-1' })}>${children('split.label')}</button>\n` +
    `<ng-template ${surface}>${panel.map((name) => `<${name}>`).join('')}${list ? `<${tag('nav', list)}>${links}</nav>` : links}${panel
      .toReversed()
      .map((name) => `</${name}>`)
      .join('')}</ng-template>\n` +
    `</div>`
  );
};

const SHAPES = {
  trigger: triggerOf,
  wrapped: wrappedOf,
  content: contentHostOf,
  items: contentHostOf,
  template: (row) =>
    `<${row.host} ${[...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n` +
    `<ng-template [${row.slide}]="node.children" let-slide>\n${children('[slide]')}\n</ng-template>\n` +
    `</${row.host}>`,
};

/** The `@switch` over every registry row, one branch per family written by its row's shape. */
export const sdkPartHostsOf = (rows = SDK_PARTS) =>
  `@switch (part.kind) {${Object.entries(rows)
    .map(
      ([kind, row]) =>
        `@case ('${kind}') {${
          row.headless
            ? `@if (part.tier === 'headless') {${headlessHostOf(kind, row)}} @else {${SHAPES[row.shape](row)}}`
            : SHAPES[row.shape](row)
        }}`,
    )
    .join('')}}`;

/** The `@switch` over every `place: 'anywhere'` role of every headless row, one branch per `<kind>.<role>`. */
export const sdkPartRolesOf = (rows = SDK_PARTS) =>
  `@switch (node.roleKey) {${Object.entries(rows)
    .flatMap(([kind, row]) =>
      Object.entries(row.headless?.roles ?? {})
        .filter(([, role]) => role.place === 'anywhere')
        .map(
          ([name, role]) =>
            `@case ('${kind}.${name}') {<${roleTagOf(role, ['[class]="node.className"'])}>\n${children('node.children')}\n</${role.tag}>}`,
        ),
    )
    .join('')}}`;

/** The source of `sdk-part-imports.ts`: every row's SDK import, as one array the component imports. */
export const sdkPartImportsOf = (rows = SDK_PARTS) => {
  const names = [
    ...new Set(Object.values(rows).flatMap((row) => [row.imports, row.headless?.imports ?? []].flat())),
  ].sort();

  return `import { ${names.join(', ')} } from '@ethlete/components';\n\nexport const SDK_PART_IMPORTS = [${names.join(', ')}] as const;\n`;
};

const sourcesOf = async (dir) =>
  (await readdir(dir, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts'))
    .map((entry) => join(entry.parentPath, entry.name));

const firstSentenceOf = (text) => {
  const flat = text
    .replace(/\{@link\s+([^}\s]+)[^}]*\}/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();

  return flat.match(/^.*?(?<!\be\.g|\bi\.e)\.(?=\s|$)/u)?.[0] ?? flat;
};

const classDocOf = async (name, files) => {
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    if (!text.includes(`export class ${name}`)) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const found = source.statements.find((node) => ts.isClassDeclaration(node) && node.name?.text === name);
    const comment = found?.jsDoc?.at(-1)?.comment;
    if (!comment) throw new Error(`${name} (${file}) has no JSDoc`);

    return firstSentenceOf(ts.getTextOfJSDocComment(comment) ?? '');
  }
  throw new Error(`class ${name} not found under ${COMPONENTS_DIR}`);
};

/** `{ <kind>: { default } }`: the first JSDoc sentence of each row's `component` class under `libs/components`. */
export const sdkPartDocsOf = async (rows = SDK_PARTS, dir = COMPONENTS_DIR) => {
  const files = await sourcesOf(dir);

  return Object.fromEntries(
    await Promise.all(
      Object.entries(rows).map(async ([kind, row]) => [
        kind,
        {
          default: await classDocOf(row.component, files),
          ...(row.headless ? { headless: await classDocOf(row.headless.component, files) } : {}),
        },
      ]),
    ),
  );
};

const format = async (text, filepath) =>
  prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });

/** `component` (the source of `free-section.component.ts`) with its generated region rewritten from `rows`. */
export const withSdkPartHostsOf = async (component, rows = SDK_PARTS, filepath = COMPONENT_FILE) => {
  let text = component;
  for (const [name, generate] of [
    ['hosts', sdkPartHostsOf],
    ['roles', sdkPartRolesOf],
  ]) {
    const [startMark, endMark] = REGIONS[name];
    const start = text.indexOf(startMark);
    const end = text.indexOf(endMark);
    if (start < 0 || end < start) throw new Error(`${filepath}: ${startMark} … ${endMark} fehlt`);
    text = `${text.slice(0, start + startMark.length)}${generate(rows)}${text.slice(end)}`;
  }

  return format(text, filepath);
};

/** The generated files for `families` (or, given, `rows`), formatted: `{ component, imports, docs, inputs }`. */
export const generatedOf = async (rows = null, component = null, families = SDK_PART_FAMILIES) => {
  const inputs = await sdkPartInputsOf(families);
  const fresh =
    rows ??
    Object.fromEntries(Object.entries(families).map(([kind, family]) => [kind, { ...family, inputs: inputs[kind] }]));

  return {
    component: await withSdkPartHostsOf(component ?? (await readFile(COMPONENT_FILE, 'utf8')), fresh),
    imports: await format(sdkPartImportsOf(fresh), IMPORTS_FILE),
    docs: await format(JSON.stringify(await sdkPartDocsOf(fresh)), SDK_PART_DOCS_FILE),
    inputs: await format(sdkPartInputsSourceOf(inputs), SDK_PART_INPUTS_FILE),
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--write';
  const next = await generatedOf();
  const stale = [];
  for (const [file, text] of [
    [COMPONENT_FILE, next.component],
    [IMPORTS_FILE, next.imports],
    [SDK_PART_DOCS_FILE, next.docs],
    [SDK_PART_INPUTS_FILE, next.inputs],
  ]) {
    const now = await readFile(file, 'utf8').catch(() => '');
    if (now === text) continue;
    stale.push(file);
    if (mode === '--write') await writeFile(file, text);
  }
  if (mode === '--check' && stale.length) {
    console.error(`veraltet: ${stale.join(', ')}; node apps/studio-v3/electron/sdk-part-hosts.mjs`);
    process.exit(1);
  }
  console.log(
    stale.length ? `${mode === '--write' ? 'geschrieben' : 'würde schreiben'}: ${stale.join(', ')}` : 'aktuell',
  );
}
