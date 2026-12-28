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

/** `{ '<part>.md': text }`: everything the generated input list knows of each SDK part, its headless directives included. */
export const sdkDocsOf = ({ parts }) =>
  Object.fromEntries(
    Object.entries(parts).map(([part, { classes, variables }]) => [
      `${part}.md`,
      `${[
        `# ${part}`,
        ...Object.entries(classes).map(([name, one]) => classTextOf(name, one)),
        ...(variables.length ? [`## Variables\n\n${variables.map((name) => `\`${name}\``).join(', ')}`] : []),
      ].join('\n\n')}\n`,
    ]),
  );
