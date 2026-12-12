import type { RenderedTonal } from '../../../libs/studio/src/lib/design/system/theme-contrast.ts';

const TONAL_PART = /<et-(?:badge|chip)\b[^>]*>/gu;
const FILLED_PART = /(?:\s|^)\[?variant\]?\s*=\s*(?:"(?:'filled'|filled)"|'(?:"filled"|filled)')/u;
const COLOR_OF_PART = /(?:\s|^)(\[?)color\]?\s*=\s*(?:"([^"]*)"|'([^']*)')/u;
const PROVIDED = (name: string) => new RegExp(`(\\[?)${name}\\]?\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gu');

const valuesOf = (source: string, name: string): (string | null)[] | 'all' => {
  const names: string[] = [];

  for (const [, bound, plain, quoted] of source.matchAll(PROVIDED(name))) {
    const value = (plain ?? quoted ?? '').trim();
    const literal = /^(['"])([\w-]+)\1$/u.exec(value)?.[2];

    if (!bound) names.push(value);
    else if (literal) names.push(literal);
    else return 'all';
  }

  return names;
};

const surfacesOf = (source: string): RenderedTonal['surfaces'] => {
  const provided = valuesOf(source, 'etProvideSurface');

  return provided === 'all' ? 'all' : provided.length ? provided : [null];
};

/** The colour themes and surfaces the badges and chips of a drawing show, or `null` when it draws none. */
export const renderedTonalOf = (source: string): RenderedTonal | null => {
  const parts = source.match(TONAL_PART)?.filter((part) => !FILLED_PART.test(part));
  if (!parts?.length) return null;

  const provided = valuesOf(source, 'etProvideColor');
  const colors = new Set<string | null>();

  for (const part of parts) {
    const match = COLOR_OF_PART.exec(part);
    if (!match) {
      for (const color of provided === 'all' ? [] : provided.length ? provided : [null]) colors.add(color);
      if (provided === 'all') return { colors: 'all', surfaces: surfacesOf(source) };
      continue;
    }

    const value = (match[2] ?? match[3] ?? '').trim();
    const literal = match[1] ? /^(['"])([\w-]+)\1$/u.exec(value)?.[2] : value;
    if (!literal) return { colors: 'all', surfaces: surfacesOf(source) };
    colors.add(literal);
  }

  return { colors: [...colors], surfaces: surfacesOf(source) };
};
