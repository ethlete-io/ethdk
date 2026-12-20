import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';

export const SDK_PART_DOCS_FILE = fileURLToPath(new URL('./sdk-part-docs.json', import.meta.url));

const SHAPE_PROMPT = {
  content: 'the part content',
  template: 'the slides, one per child (a `<studio-repeat>` inside gives one slide per row)',
  items: 'the cards, one per child (a `<studio-repeat>` inside gives one card per row)',
  image: 'one `<studio-media kind="image">`, nothing else',
};

const LADDER =
  'Style a part kind in this order and stop at the first step that fits: 1. an input from its list; 2. a `--et-*` variable from its list, set on the part in `parts.json`; 3. only when the brief or a comment asks for a different anatomy than the default: `"tier": "headless"` on the part in `parts.json`, where the kind lists a headless tier.';

const docsOfFile = () => JSON.parse(readFileSync(SDK_PART_DOCS_FILE, 'utf8'));

const inputOf = (name, input) => {
  const values = input.values.map((value) => (input.about?.[value] ? `${value} (${input.about[value]})` : value));

  return `\`${name}\` ${values.join(', ')}; default ${input.fallback}`;
};

const itemOf = (kind, row, docs) => {
  const purpose = docs[kind]?.default;
  if (!purpose) throw new Error(`sdk-part-docs.json has no purpose for the part kind "${kind}"`);
  const shape = SHAPE_PROMPT[row.shape];
  if (!shape) throw new Error(`no prompt phrase for the shape "${row.shape}" of "${kind}"`);
  const inputs = Object.entries(row.inputs).map(([name, input]) => inputOf(name, input));
  const parts = [
    `- \`${kind}\` (\`${row.host}\`): ${purpose} Children: ${shape}.`,
    `Inputs: ${inputs.length ? inputs.join('; ') : 'none (an empty `appearance` `{}`)'}.`,
  ];
  if (row.vars.length) parts.push(`Variables: ${row.vars.map((name) => `\`${name}\``).join(', ')}.`);
  if (row.headless) parts.push(headlessOf(row.headless));

  return parts.join(' ');
};

const roleOf = (name, role) =>
  `\`${name}\` (renders as \`${role.tag}\`, ${role.place === 'host' ? 'a direct child of the part' : 'anywhere in the part'}${role.required ? ', exactly once' : ''}: ${role.about})`;

const headlessOf = (headless) =>
  `Headless tier: your own anatomy inside the part, each piece marked with \`studio-role\`: ${Object.entries(
    headless.roles,
  )
    .map(([name, role]) => roleOf(name, role))
    .join(', ')}. A role element renders as the tag named, so select it by class, never by tag.`;

/** The prompt list of the SDK part kinds: one item per registry row, written from the row and its JSDoc purpose. */
export const sdkPartsPromptOf = (rows = SDK_PARTS, docs = docsOfFile()) =>
  [LADDER, ...Object.entries(rows).map(([kind, row]) => itemOf(kind, row, docs))].join('\n');
