import { siteStyleOf } from '../src/app/direction-theme.ts';
import { ALLOWED_ATTRIBUTES } from '../src/app/free-section.ts';
import { MAX_ROWS } from './data-sets.mjs';
import { ICON_NAMES } from './icons.mjs';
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

const TONE_STATES = ['rest', 'hover', 'focus', 'active', 'disabled'];
/** What each variable of the theme is for; those of `TONE_STATES` stand under the name before the state. */
const USES = [
  [['--et-surface-background'], 'the ground of an area'],
  [['--et-surface-next-background'], 'the ground one level above it'],
  [['--et-surface-text', '--et-surface-text-muted', '--et-surface-text-subtle'], 'text, secondary, tertiary'],
  [['--et-surface-border'], 'lines'],
  [['--et-surface-tint'], 'only mixed in weakly over a ground, as `bg-(--et-surface-tint)/10`, never at full strength'],
  [['--et-tone-fill'], 'a filled area'],
  [['--et-tone-on-fill'], 'text on it'],
  [['--et-tone-text'], 'coloured text on a surface'],
  [['--et-radius-xs', '--et-radius-sm', '--et-radius-md', '--et-radius-lg'], 'corners'],
  [['--et-font-family'], 'body font'],
  [['--material-surface', '--material-blur', '--material-edge'], 'over a picture'],
];

const themeTokensPrompt = () => {
  const vars = themeVarsOf();
  const spaces = vars.filter((name) => name.startsWith('--space-'));
  const sizes = vars.filter((name) => name.startsWith('--font-size-'));
  const isTone = (name) => name.startsWith('--et-tone-');
  const used = USES.flatMap(([own]) =>
    own.flatMap((name) => (isTone(name) ? TONE_STATES.map((state) => `${name}-${state}`) : name)),
  );
  const rest = vars.filter((name) => !spaces.includes(name) && !sizes.includes(name) && name !== '--spacing');
  const unknown = [...rest.filter((name) => !used.includes(name)), ...used.filter((name) => !rest.includes(name))];
  if (unknown.length) throw new Error(`the prompt and the theme differ in ${unknown.join(', ')}; fix the list of uses`);
  const uses = USES.map(([own, use]) => `${names(own.map((name) => (isTone(name) ? `${name}-*` : name)))} (${use})`);

  return [
    `Tokens Studio sets on every frame: spacing ${names([spaces[0]])} to ${names([spaces.at(-1)])} (every step in between), text sizes ${names([sizes[0]])} to ${names([sizes.at(-1)])} (the steps of \`text-*\`), and ${uses.join(', ')}, \`*\` being ${names(TONE_STATES)}; 1rem = 10px. Any other \`--et-*\` name must exist in the SDK.`,
    `The product's primary colour is ${requiredVar(vars, '--et-tone-fill-rest')}, text on it ${requiredVar(vars, '--et-tone-on-fill-rest')}; ${requiredVar(vars, '--et-surface-text')} is ink, never the brand colour.`,
    'The accent colour: `etProvideColor="accent"` on an element makes these tone variables the accent there and below it; an SDK control takes `color="accent"` instead.',
  ].join('\n  ');
};

/** The levels and colours of a product's own themes file, by the names `etProvideSurface` and `etProvideColor` take. */
export const themesFactOf = ({ surfaceThemes, colorThemes }) => {
  const levels = surfaceThemes.map(
    ({ name, type, elevation, isDefault }) =>
      `\`${name}\` (${type}, elevation ${elevation}${isDefault ? ', the page itself' : ''})`,
  );
  const colors = colorThemes.map(({ name, isDefault }) => `\`${name}\`${isDefault ? ' (default)' : ''}`);

  return `surface levels for \`etProvideSurface\`: ${levels.join(', ')}; colours for \`etProvideColor\`: ${colors.join(', ')}`;
};

const studioElementsPrompt = () => {
  const taken = Object.entries(ALLOWED_ATTRIBUTES);
  const studio = taken.map(([tag, attributes]) => `\`${tag}\` (${attributes.join(', ')})`);

  return `The only attributes each of Studio's elements takes: ${studio.join(', ')}.`;
};

/** The blocks of the closed lists the checks read, keyed by the marker name `agent-prompt.md` uses. */
export const VOCABULARY_BLOCKS = {
  'theme-tokens': themeTokensPrompt,
  'studio-elements': studioElementsPrompt,
  'icon-names': () => `- Every shipped set holds these icons: ${names(ICON_NAMES)}.`,
  'reply-max-length': () => String(REPLY_MAX_LENGTH),
  'data-set-max-rows': () => String(MAX_ROWS),
};
