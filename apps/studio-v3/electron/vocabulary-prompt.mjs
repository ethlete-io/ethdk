import { siteStyleOf } from '../src/app/direction-theme.ts';
import { ALLOWED_ATTRIBUTES, ALLOWED_AT_RULES, FREE_TAGS, PLAIN_ATTRIBUTES } from '../src/app/free-section.ts';
import { MAX_ROWS } from './data-sets.mjs';
import { ICON_NAMES } from './icons.mjs';
import { PAGE_AREAS } from './page.mjs';
import { REPLY_MAX_LENGTH } from './replies.mjs';

const SAMPLE_DIRECTION = {
  colors: { primary: '#336699', background: '#ffffff', text: '#111111' },
  fonts: { heading: 'Inter', body: 'Inter' },
  radius: 4,
};

const names = (list) => list.map((name) => `\`${name}\``).join(', ');

/** The custom properties Studio writes on every site frame, in the order it writes them. */
export const themeVarsOf = () =>
  Object.keys(siteStyleOf(SAMPLE_DIRECTION, { palette: null, typography: null, spacing: null })).filter((name) =>
    name.startsWith('--'),
  );

const requiredVar = (vars, name) => {
  if (!vars.includes(name))
    throw new Error(`the theme no longer writes ${name}; fix the prompt sentence that names it`);

  return `\`var(${name})\``;
};

const themeTokensPrompt = () => {
  const vars = themeVarsOf();
  const spaces = vars.filter((name) => name.startsWith('--space-'));
  const sizes = vars.filter((name) => name.startsWith('--font-size-'));
  const rest = vars.filter((name) => !spaces.includes(name) && !sizes.includes(name) && name !== '--spacing');

  return [
    `Tokens Studio sets on every frame: spacing ${names([spaces[0]])} to ${names([spaces.at(-1)])} (every step in between), text sizes ${names(sizes)}, and ${names(rest)}; 1rem = 10px. Any other \`--et-*\` name must exist in the SDK.`,
    `The product's primary colour (brand fills, kicker, dots, accent text) is ${requiredVar(vars, '--et-tone-fill-rest')}, text on it ${requiredVar(vars, '--et-tone-on-fill-rest')}; ${requiredVar(vars, '--et-surface-text')} is ink, never the brand colour.`,
  ].join('\n  ');
};

const elementsPrompt = () => {
  const studio = Object.entries(ALLOWED_ATTRIBUTES).map(([tag, attributes]) => `\`${tag}\` (${attributes.join(', ')})`);

  return `- \`html\` uses only these elements: ${FREE_TAGS.join(', ')}; they take only the attributes ${PLAIN_ATTRIBUTES.join(', ')} (\`href\` is \`#\`; \`studio-role\` only inside a \`<studio-part>\`). Studio's own elements and the only attributes each takes: ${studio.join(', ')}.`;
};

/** The blocks of the closed lists the checks read, keyed by the marker name `agent-prompt.md` uses. */
export const VOCABULARY_BLOCKS = {
  'theme-tokens': themeTokensPrompt,
  'markup-elements': elementsPrompt,
  'css-at-rules': () => `Only these at-rules: ${ALLOWED_AT_RULES.map((name) => `\`@${name}\``).join(', ')}.`,
  'icon-names': () => `- Every shipped set holds these icons: ${names(ICON_NAMES)}.`,
  'page-areas': () => names(PAGE_AREAS),
  'reply-max-length': () => String(REPLY_MAX_LENGTH),
  'data-set-max-rows': () => String(MAX_ROWS),
};
