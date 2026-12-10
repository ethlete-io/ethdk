import { withoutComments } from './css-source.mts';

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
] as const;

const referenceTo = (token: string) => `var\\(\\s*${token}\\s*(?=[,)])`;
const placeholderValueOf = ({ token, neutral }: (typeof placeholders)[number]) => `var(${token}, var(${neutral}))`;

export const colourPlaceholderGuidance =
  'Use SDK neutral surface placeholders until the product colours merge. ' +
  placeholders.map((placeholder) => `${placeholder.role}: ${placeholderValueOf(placeholder)}`).join('; ') +
  '.';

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
