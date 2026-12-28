import { readdirSync, readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One generated page per SDK part, written by `node apps/studio-v3/electron/sdk-part-hosts.mjs`. */
export const SDK_DOCS_DIR = fileURLToPath(new URL('./sdk-docs', import.meta.url));

/** The Claude permission rule that lets an agent read the pages, and only read them. */
export const SDK_DOCS_RULE = `Read(/${SDK_DOCS_DIR}/**)`;

export const sdkDocFilesIn = async (dir = SDK_DOCS_DIR) =>
  (await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => []))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

/** The pages with functions that belong to no part in `parts`. @param {Set<string>} parts */
export const sdkFunctionPagesBeside = (parts) =>
  readdirSync(SDK_DOCS_DIR, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.md') && !parts.has(name.slice(0, -3)))
    .filter((name) => /^## Functions$/mu.test(readFileSync(join(SDK_DOCS_DIR, name), 'utf8')))
    .map((name) => name.slice(0, -3))
    .sort();

const defaultOf = (input) => {
  if (input.required) return 'required';
  if (input.unset || input.default === null) return 'not set by default';

  return input.default === undefined ? null : `default \`${input.default === '' ? "''" : input.default}\``;
};

/** One line per input; `name` stands as it is written in a tag, and a field of a config object below its input. */
const inputLinesOf = (inputs, indent = '') =>
  Object.entries(inputs).flatMap(([name, input]) => {
    const { type, values, open, fields, doc } = input;
    const facts = [
      values && !open ? values.map((value) => `\`${value}\``).join(', ') : `\`${type}\``,
      ...(values && open ? [`such as ${values.map((value) => `\`${value}\``).join(', ')}`] : []),
      defaultOf(input),
      ...(input.perScreenSize ? ['per screen size too'] : []),
      ...(input.creationOnly ? ['read once, when the part is created'] : []),
    ].filter(Boolean);

    return [
      `${indent}- \`${input.twoWay ? `[(${name})]` : name}\`: ${facts.join('; ')}.${doc ? ` ${doc}` : ''}`,
      ...(fields ? inputLinesOf(fields, `${indent}  `) : []),
    ];
  });

const slotLineOf = (slots) =>
  `Takes as content: ${slots.map((slot) => (slot === '*' ? 'anything' : `\`${slot}\``)).join(', ')}.`;

const classTextOf = (name, { from, selector, slots, doc, inputs }) =>
  [
    `## ${selector ? `\`${selector}\`` : name}`,
    [doc, from ? `From \`${from}\`.` : null].filter(Boolean).join(' '),
    slots ? slotLineOf(slots) : '',
    inputLinesOf(inputs).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

const codeOf = (text) => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);

const sentenceOf = (text) => (/[.!?:]$/u.test(text) ? text : `${text}.`);

/** A parameter only when its signature does not say it all. */
const parameterLinesOf = ({ calls }) =>
  calls
    .flatMap(({ parameters }) => parameters)
    .flatMap(({ name, default: fallback, fieldDefaults, doc }) => {
      const fields = Object.entries(fieldDefaults).map(([field, value]) => `\`${field}\` ${codeOf(value)}`);
      const facts = [
        ...(fallback && fallback !== '{}' ? [`default ${codeOf(fallback)}`] : []),
        ...(fields.length ? [`defaults: ${fields.join(', ')}`] : []),
      ].join('; ');

      return facts || doc ? [`  - \`${name}\`: ${[facts, doc].filter(Boolean).map(sentenceOf).join(' ')}`] : [];
    });

const functionLinesOf = (one) => [
  `- ${[
    one.calls.map(({ text }) => codeOf(text)).join(' or '),
    one.doc && sentenceOf(one.doc),
    one.returnDoc && `Returns: ${sentenceOf(one.returnDoc)}`,
    one.atCreation && 'Only in a field or the constructor.',
  ]
    .filter(Boolean)
    .join(' ')}`,
  ...new Set(parameterLinesOf(one)),
];

const fieldLineOf = ({ name, optional, type, values, default: fallback, doc }) =>
  `  - \`${name}${optional ? '?' : ''}\`: ${[
    values ? values.map(codeOf).join(', ') : codeOf(type),
    ...(fallback ? [`default ${codeOf(fallback)}`] : []),
  ].join('; ')}.${doc ? ` ${sentenceOf(doc)}` : ''}`;

const makersTextOf = (page, madeBy) =>
  madeBy.length
    ? `Made by ${madeBy.map((one) => `\`${one.name}\`${one.page === page ? '' : ` (\`${one.page}\`)`}`).join(', ')}.`
    : null;

const typeLinesOf = (page, { name, madeBy, doc, values, text, bases = [], fields = [] }) => [
  `- \`${name}\`: ${[
    values && `${values.map(codeOf).join(', ')}.`,
    text && `${codeOf(text)}.`,
    bases.length && `All of ${bases.map(codeOf).join(', ')}${fields.length ? ' and:' : '.'}`,
    doc && sentenceOf(doc),
    makersTextOf(page, madeBy),
  ]
    .filter(Boolean)
    .join(' ')}`.replace(/: $/u, ':'),
  ...fields.map(fieldLineOf),
];

const functionsTextOf = (page, { from, functions, types }) => [
  `## Functions\n\nCalled in the class, imported from \`${from}\`.\n\n${functions.flatMap(functionLinesOf).join('\n')}`,
  ...(types.length ? [`## Types\n\n${types.flatMap((one) => typeLinesOf(page, one)).join('\n')}`] : []),
];

/** `{ '<part>.md': text }`: everything the generated input list knows of each SDK part, its headless directives included, and the `functionPages` (see `sdkFunctionPagesOf`) a class calls. */
export const sdkDocsOf = ({ parts }, functionPages) =>
  Object.fromEntries(
    [...new Set([...Object.keys(parts), ...Object.keys(functionPages)])].map((part) => {
      const { classes, variables } = parts[part] ?? { classes: {}, variables: [] };

      return [
        `${part}.md`,
        `${[
          `# ${part}`,
          ...Object.entries(classes).map(([name, one]) => classTextOf(name, one)),
          ...(functionPages[part] ? functionsTextOf(part, functionPages[part]) : []),
          ...(variables.length ? [`## Variables\n\n${variables.map((name) => `\`${name}\``).join(', ')}`] : []),
        ].join('\n\n')}\n`,
      ];
    }),
  );
