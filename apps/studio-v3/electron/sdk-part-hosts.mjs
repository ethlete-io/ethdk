import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';

export const COMPONENT_FILE = fileURLToPath(new URL('../src/app/free-section.component.ts', import.meta.url));
export const IMPORTS_FILE = fileURLToPath(new URL('../src/app/sdk-part-imports.ts', import.meta.url));

const START = '<!-- sdk-part-hosts -->';
const END = '<!-- /sdk-part-hosts -->';

const staticAttrsOf = (row) =>
  Object.entries(row.attrs).map(([name, value]) => (value === '' ? name : `${name}="${value}"`));

const bindingsOf = (row) => [
  '[attr.data-part-id]="part.id"',
  ...Object.keys(row.inputs).map((name) => `[${name}]="part.inputs.${name}"`),
  '[style]="part.style"',
  ...(row.disables ? ['[disabled]="disabled()"'] : []),
  '[class]="node.className"',
  'etPart',
];

const children = (list) => `<ng-container *ngTemplateOutlet="nodesTpl; context: { $implicit: ${list} }" />`;

const SHAPES = {
  content: (row) =>
    `<${row.host} ${[...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n${children('node.children')}\n</${row.host}>`,
  template: (row) =>
    `<${row.host} ${[...bindingsOf(row), ...staticAttrsOf(row)].join(' ')}>\n` +
    `<ng-template [${row.slide}]="node.children" let-slide>\n${children('[slide]')}\n</ng-template>\n` +
    `</${row.host}>`,
  image: (row) =>
    `@if (IMAGE_OF(node.children); as image) {<${row.host} ${[
      ...bindingsOf(row),
      '[attr.data-image]="image.asset ?? null"',
      `[attr.data-image-state]="image.asset && images()[image.asset] ? 'real' : 'placeholder'"`,
      `[attr.title]="image.purpose ? image.label + ' · ' + image.purpose + ' ' + image.aspect : image.label"`,
      '[defaultSrc]="(image.asset && images()[image.asset]) || PLACEHOLDER_SRC_OF({ id: image.asset ?? image.label, label: image.label, aspect: image.aspect })"',
      '[alt]="image.label"',
      '[aspectRatio]="ASPECT_RATIO_OF(image.aspect)"',
      ...staticAttrsOf(row),
    ].join(' ')} />}`,
};

/** The `@switch` over every registry row, one branch per family written by its row's shape. */
export const sdkPartHostsOf = (rows = SDK_PARTS) =>
  `@switch (part.kind) {${Object.entries(rows)
    .map(([kind, row]) => `@case ('${kind}') {${SHAPES[row.shape](row)}}`)
    .join('')}}`;

/** The source of `sdk-part-imports.ts`: every row's SDK import, as one array the component imports. */
export const sdkPartImportsOf = (rows = SDK_PARTS) => {
  const names = [...new Set(Object.values(rows).map((row) => row.imports))].sort();

  return `import { ${names.join(', ')} } from '@ethlete/components';\n\nexport const SDK_PART_IMPORTS = [${names.join(', ')}] as const;\n`;
};

const format = async (text, filepath) =>
  prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });

/** `component` (the source of `free-section.component.ts`) with its generated region rewritten from `rows`. */
export const withSdkPartHostsOf = async (component, rows = SDK_PARTS, filepath = COMPONENT_FILE) => {
  const start = component.indexOf(START);
  const end = component.indexOf(END);
  if (start < 0 || end < start) throw new Error(`${filepath}: ${START} … ${END} fehlt`);

  return format(`${component.slice(0, start + START.length)}${sdkPartHostsOf(rows)}${component.slice(end)}`, filepath);
};

/** Both generated files for `rows`, formatted: `{ component, imports }`. */
export const generatedOf = async (rows = SDK_PARTS, component = null) => ({
  component: await withSdkPartHostsOf(component ?? (await readFile(COMPONENT_FILE, 'utf8')), rows),
  imports: await format(sdkPartImportsOf(rows), IMPORTS_FILE),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--write';
  const next = await generatedOf();
  const stale = [];
  for (const [file, text] of [
    [COMPONENT_FILE, next.component],
    [IMPORTS_FILE, next.imports],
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
