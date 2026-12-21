import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';

export const SDK_PART_DOCS_FILE = fileURLToPath(new URL('./sdk-part-docs.json', import.meta.url));

const LADDER =
  'Use these parts where they fit the composition; a layout draft may build its own anatomy in plain markup. Write `appearance` as `{}` for the SDK defaults or with the inputs you want: Studio refuses an input, value or `--et-*` variable a part does not take and names the ones it takes. A kind marked headless also takes `"tier": "headless"`: your own anatomy inside the part, each piece marked with `studio-role`; Studio names the roles it needs. A role element renders as an SDK tag, so select it by class, never by tag.';

const docsOfFile = () => JSON.parse(readFileSync(SDK_PART_DOCS_FILE, 'utf8'));

const itemsLineOf = (rows) => {
  const kinds = Object.entries(rows)
    .filter(([, row]) => row.shape !== 'content' && row.shape !== 'trigger')
    .map(([kind]) => `\`${kind}\``);

  return kinds.length
    ? [
        `In ${new Intl.ListFormat('en').format(kinds)} every child is one card, slide, tab, panel or crumb; a \`<studio-repeat>\` inside gives one per row.`,
      ]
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
    `In ${kinds} every link \`<a href>\` (also inside a \`<studio-repeat>\` or a list) is one entry of what the part opens, and the other children (text, \`<studio-icon>\`) are the label of its trigger button; ${opens}. Studio refuses one without a link.`,
  ];
};

const itemOf = (kind, row, docs) => {
  const purpose = docs[kind]?.default;
  if (!purpose) throw new Error(`sdk-part-docs.json has no purpose for the part kind "${kind}"`);

  return `- \`${kind}\` (\`${row.host}\`${row.headless ? ', headless too' : ''}): ${purpose}`;
};

/** The prompt list of the SDK part kinds: one line per registry row, its name and the first JSDoc sentence of its component. */
export const sdkPartsPromptOf = (rows = SDK_PARTS, docs = docsOfFile()) =>
  [
    LADDER,
    ...itemsLineOf(rows),
    ...labelsLineOf(rows),
    ...triggersLineOf(rows),
    ...Object.entries(rows).map(([kind, row]) => itemOf(kind, row, docs)),
  ].join('\n');
