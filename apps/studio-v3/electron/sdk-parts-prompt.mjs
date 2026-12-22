import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';

const EXAMPLES_FILE = fileURLToPath(new URL('./sdk-tag-examples.json', import.meta.url));

const examplesOfFile = () => JSON.parse(readFileSync(EXAMPLES_FILE, 'utf8'));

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
