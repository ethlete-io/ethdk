import { coloursIn, withoutVarFallbacks } from './colour.mts';

const STATIC_CLASS = /(?<![\w.[-])class\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const BOUND_CLASS = /\[(?:class|ngClass)\]\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const STRING_LITERAL = /'([^']*)'|`([^`]*)`|"([^"]*)"/gu;

const classStringsOf = (source: string) => [
  ...[...source.matchAll(STATIC_CLASS)].map((match) => match[1] ?? match[2] ?? ''),
  ...[...source.matchAll(BOUND_CLASS)].flatMap((match) =>
    [...(match[1] ?? match[2] ?? '').matchAll(STRING_LITERAL)].map(
      (literal) => literal[1] ?? literal[2] ?? literal[3] ?? '',
    ),
  ),
];

const arbitraryValueOf = (token: string) => {
  const open = token.indexOf('[');

  return open === -1 || !token.endsWith(']') ? '' : token.slice(open + 1, -1).replaceAll('_', ' ');
};

/** The classes in template class strings whose arbitrary value holds a literal colour (`bg-[#123456]`, `hover:text-[rgb(1,2,3)]`). */
export const literalColourClassesOf = (source: string): string[] => [
  ...new Set(
    classStringsOf(source)
      .flatMap((value) => value.split(/\s+/u))
      .filter((token) => coloursIn(withoutVarFallbacks(arbitraryValueOf(token))).length > 0),
  ),
];

export const literalColourClassMessageOf = (key: string, classes: readonly string[]) =>
  `Richtung ${key}: feste Farben in Klassen: ${classes.join(', ')} - nimm die Theme-Utilities ` +
  '(bg-surface-*, text-tone-*, border-tone-*) statt eines festen Farbwerts.';
