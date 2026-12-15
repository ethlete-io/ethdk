import { withoutComments } from './source-css.mts';

const placeholders = [
  {
    role: 'Background',
    token: '--studio-placeholder-background',
    neutral: '--et-surface-background',
    label: 'Hintergrund',
  },
  { role: 'Text', token: '--studio-placeholder-text', neutral: '--et-surface-text', label: 'Text' },
  {
    role: 'Muted text',
    token: '--studio-placeholder-text-muted',
    neutral: '--et-surface-text-muted',
    label: 'gedämpfter Text',
  },
  {
    role: 'Subtle text',
    token: '--studio-placeholder-text-subtle',
    neutral: '--et-surface-text-subtle',
    label: 'dezenter Text',
  },
  { role: 'Border', token: '--studio-placeholder-border', neutral: '--et-surface-border', label: 'Rahmen' },
  { role: 'Accent', token: '--studio-placeholder-accent', neutral: '--et-surface-text', label: 'Akzent' },
  {
    role: 'On accent',
    token: '--studio-placeholder-on-accent',
    neutral: '--et-surface-background',
    label: 'Text auf Akzent',
  },
] as const;

const roleTokens: Record<string, string> = {
  '--studio-placeholder-background': '--et-surface-background',
  '--studio-placeholder-text': '--et-surface-text',
  '--studio-placeholder-text-muted': '--et-surface-text-muted',
  '--studio-placeholder-text-subtle': '--et-surface-text-subtle',
  '--studio-placeholder-border': '--et-surface-border',
  '--studio-placeholder-accent': '--et-tone-fill',
  '--studio-placeholder-on-accent': '--et-tone-on-fill',
};
const logoRoleTokens: Record<string, string> = {
  background: '--et-surface-background',
  text: '--et-surface-text',
  accent: '--et-tone-fill',
  'on-accent': '--et-tone-on-fill',
};
const neutralOf = (token: string) => placeholders.find((placeholder) => placeholder.token === token)?.neutral;

const referenceTo = (token: string) => `var\\(\\s*${token}\\s*(?=[,)])`;
const placeholderValueOf = ({ token, neutral }: (typeof placeholders)[number]) => `var(${token}, var(${neutral}))`;

const colourPlaceholderGuidance =
  'Use SDK neutral surface placeholders until the product colours merge; the accent is neutral too, never search ' +
  'the SDK for a colour token. ' +
  placeholders.map((placeholder) => `${placeholder.role}: ${placeholderValueOf(placeholder)}`).join('; ') +
  '. For a raised surface (card, panel, dialog, summary box), apply etAutoSurface to the element that paints it ' +
  'and keep the background placeholder on that element. Import AutoSurfaceDirective from @ethlete/core. ' +
  'Add it to the standalone component’s imports for a template element, or to hostDirectives if :host paints ' +
  'the surface. It resolves the surface one elevation above its parent.';

export const colourGuidanceOf = (sdk: boolean, product: string) =>
  sdk
    ? colourPlaceholderGuidance
    : `This product has no base: colours come from the product's foundations/colors part as plain --${product}-* custom properties ` +
      '(for example background, text, border); the user merges it, then tokens appear.';

export const colourPlaceholdersOf = (css: string) =>
  placeholders.filter(({ token }) => hasReference(withoutComments(css), token));

export const withoutColourPlaceholders = (css: string) =>
  placeholders.reduce(
    (result, { token, neutral }) =>
      result.replace(new RegExp(`var\\(\\s*${token}\\s*,\\s*var\\(\\s*${neutral}\\s*\\)\\s*\\)`, 'gu'), ''),
    withoutComments(css),
  );

const hasReference = (css: string, token: string) => new RegExp(referenceTo(token), 'u').test(css);

export const isOnlyPlaceholderFallback = (css: string, token: string) =>
  placeholders.some(({ neutral }) => token === neutral) &&
  hasReference(withoutComments(css), token) &&
  !hasReference(withoutColourPlaceholders(css), token);

const PLACEHOLDER_CALL = /var\(\s*(--studio-placeholder-[\w-]+)\s*(?:,\s*var\(\s*(--et-[\w-]+)\s*\)\s*)?\)/gu;
const LOGO_OWN_COLOUR = /(--logo-([\w-]+)\s*:\s*)([^;{}]*?)(\s*;)/gu;

const ACCENT_ROLES = new Set(['accent', 'on-accent']);
const COMPONENT_START = '@Component({';

/** The colour theme a product's accent comes from: its default colour theme, else the first one. */
export const accentThemeOf = (colorsSource: string) => {
  const start = colorsSource.search(/\bcolorThemes\b[^=]*=\s*\[/u);
  const themes = start < 0 ? '' : colorsSource.slice(start);
  const entries = [...themes.matchAll(/\{\s*name:\s*['"]([\w-]+)['"]\s*,([^{}]*)/gu)];

  return (entries.find(([, , rest]) => /isDefault:\s*true/u.test(rest ?? '')) ?? entries[0])?.[1];
};

const withHostClass = (source: string, declarationAt: number, theme: string) => {
  const start = source.lastIndexOf(COMPONENT_START, declarationAt);
  if (start < 0) return source;

  const end = source.indexOf('\n})', declarationAt);
  const body = source.slice(start, end < 0 ? source.length : end);
  const themeClass = `et-color--${theme}`;
  if (body.includes(themeClass)) return source;

  const existing = /(host:\s*\{[^}]*?\bclass:\s*')([^']*)'/u.exec(body);
  const edited = existing
    ? body.replace(existing[0], `${existing[1]}${existing[2] ? `${existing[2]} ` : ''}${themeClass}'`)
    : /host:\s*\{/u.test(body)
      ? body.replace(/host:\s*\{\s*/u, `host: { class: '${themeClass}', `)
      : body.replace(COMPONENT_START, `${COMPONENT_START}\n  host: { class: '${themeClass}' },`);

  return source.slice(0, start) + edited + source.slice(start + body.length);
};

/**
 * Swaps every placeholder that names one colour role (with its own neutral fallback or none) and every own logo
 * colour whose name is a role for the token of that role; anything else stays for the agent. A swapped logo accent
 * puts the product's accent colour theme on the logo component, so the tone tokens resolve to the accent.
 */
export const withColourRolesSwapped = (
  source: string,
  { ownColours, accentTheme }: { ownColours: boolean; accentTheme?: string },
) => {
  const swapped = source.replace(PLACEHOLDER_CALL, (call, token: string, fallback: string | undefined) => {
    const role = roleTokens[token];

    return role && (fallback === undefined || fallback === neutralOf(token)) ? `var(${role})` : call;
  });
  if (!ownColours) return swapped;

  let accentAt = -1;
  const result = swapped.replace(
    LOGO_OWN_COLOUR,
    (declaration, head: string, name: string, value: string, tail: string, at: number) => {
      const role = logoRoleTokens[name];
      if (!role || value.includes('var(--')) return declaration;
      if (ACCENT_ROLES.has(name) && accentAt < 0) accentAt = at;

      return `${head}var(${role})${tail}`;
    },
  );

  return accentAt >= 0 && accentTheme ? withHostClass(result, accentAt, accentTheme) : result;
};
