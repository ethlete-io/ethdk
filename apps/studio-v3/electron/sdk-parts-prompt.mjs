import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';

const EXAMPLES_FILE = fileURLToPath(new URL('./sdk-tag-examples.json', import.meta.url));

const LADDER =
  'Write `appearance` as `{}` for the SDK defaults or with the inputs you want: Studio refuses an input, value or `--et-*` variable a part does not take and names the ones it takes. A kind marked headless also takes `"tier": "headless"`: your own anatomy inside the part, each piece marked with `studio-role`; Studio names the roles it needs. A role element renders as an SDK tag, so select it by class, never by tag.';

const examplesOfFile = () => JSON.parse(readFileSync(EXAMPLES_FILE, 'utf8'));

const itemsLineOf = (rows) => {
  const kinds = Object.entries(rows)
    .filter(([, row]) => row.shape !== 'content' && row.shape !== 'trigger')
    .map(([kind]) => `\`${kind}\``);

  return kinds.length
    ? [`In ${new Intl.ListFormat('en').format(kinds)} every child is one card, slide, tab, panel or crumb.`]
    : [];
};

const labelsLineOf = (rows) => {
  const kinds = Object.entries(rows)
    .filter(([, row]) => row.item?.label)
    .map(([kind]) => `\`${kind}\``);

  return kinds.length
    ? [`In ${new Intl.ListFormat('en').format(kinds)} the \`aria-label\` of a child is its title.`]
    : [];
};

const triggersLineOf = (rows) => {
  const triggers = Object.entries(rows).filter(([, row]) => row.trigger);
  if (!triggers.length) return [];
  const kinds = new Intl.ListFormat('en').format(triggers.map(([kind]) => `\`${kind}\``));
  const opens = new Intl.ListFormat('en').format(
    triggers.map(([kind, row]) => `\`${kind}\` opens ${row.trigger.opens}`),
  );

  return [
    `In ${kinds} every link \`<a href>\` (also inside a list) is one entry of what the part opens, and the other children (text, \`<studio-icon>\`) are the label of its trigger button; ${opens}. Studio refuses one without a link.`,
  ];
};

const itemOf = (kind, row, examples) => {
  const purpose = examples[kind]?.about.match(/^.*?\.(?=\s|$)/u)?.[0];
  if (!purpose) throw new Error(`sdk-tag-examples.json has no purpose for the part kind "${kind}"`);

  return `- \`${kind}\` (\`${row.host}\`${row.headless ? ', headless too' : ''}): ${purpose}`;
};

/** The prompt list of the SDK part kinds: one line per registry row, its name and what it is for. */
export const sdkPartsPromptOf = (rows = SDK_PARTS, examples = examplesOfFile()) =>
  [
    LADDER,
    ...itemsLineOf(rows),
    ...labelsLineOf(rows),
    ...triggersLineOf(rows),
    ...Object.entries(rows).map(([kind, row]) => itemOf(kind, row, examples)),
  ].join('\n');

const TAGS =
  'These examples are all the docs there are; `|` parts the values an input takes. Studio refuses an input or value a tag does not take and names the ones it takes. In a page the copy, the links and the state are yours: a value in `[(value)]` or `[(checked)]` is a signal of the class.';

const valuesOf = (inputs) =>
  Object.entries(inputs)
    .map(([name, { values }]) => `\`${name}\` ${values.join('|')}`)
    .join(', ');

const tagOf = (kind, { about, html, source }, inputs = {}) => {
  const values = valuesOf(inputs);
  const code = source ? `\n  \`\`\`ts\n${source.map((line) => (line ? `  ${line}` : '')).join('\n')}\n  \`\`\`` : '';

  return `- ${kind}: ${about}${values ? ` ${values}.` : ''} \`${html}\`${code}`;
};

/** The prompt list of the SDK tags a page writes itself: per kind one sentence, the values of its inputs and one example. */
export const sdkTagsPromptOf = (rows = SDK_PARTS, examples = examplesOfFile()) =>
  [TAGS, ...Object.entries(examples).map(([kind, example]) => tagOf(kind, example, rows[kind]?.inputs))].join('\n');
