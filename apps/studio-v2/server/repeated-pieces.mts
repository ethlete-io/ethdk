import { readFileSync } from 'node:fs';
import { withoutComments } from './source-css.mts';
import type { MergedPart } from './merged-parts.mts';
import { cssOf, templatesOf } from './source-css.mts';

export type RepeatedPiece = { name: string; part: string; partName: string };

type ClassRules = Map<string, string>;

/** The components of a source without its board: a default export that sits beside named pieces. */
const piecesSourceOf = (source: string) => {
  const components = source.split(/(?=@Component\()/u).filter((chunk) => chunk.startsWith('@Component('));
  const pieces = components.filter((chunk) => !/\bexport\s+default\s+class\b/u.test(chunk));

  return (pieces.length ? pieces : components).join('\n');
};

const usedClassesOf = (source: string) =>
  new Set(
    templatesOf(source).flatMap((template) =>
      [...template.matchAll(/\sclass\s*=\s*"([^"]*)"/gu)].flatMap(([, value]) => value?.split(/\s+/u) ?? []),
    ),
  );

const declarationsOf = (body: string) =>
  body
    .split(';')
    .map((declaration) => declaration.trim().replace(/\s+/gu, ' ').toLowerCase())
    .filter((declaration) => declaration.includes(':'));

/**
 * The declarations of each class that a single-class selector styles and a piece's template uses, sorted into one
 * key. A board is left out: its layout classes repeat across parts by design.
 */
const classRulesOf = (fullSource: string): ClassRules => {
  const source = piecesSourceOf(fullSource);
  const used = usedClassesOf(source);
  const declarations = new Map<string, string[]>();

  for (const css of cssOf(source)) {
    for (const [, selectors = '', body = ''] of withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
      for (const selector of selectors.split(',').map((entry) => entry.trim())) {
        const name = /^\.([\w-]+)$/u.exec(selector)?.[1];

        if (name && used.has(name))
          declarations.set(name, [...(declarations.get(name) ?? []), ...declarationsOf(body)]);
      }
    }
  }

  return new Map(
    [...declarations].flatMap(([name, list]) => {
      const unique = [...new Set(list)].sort();

      return unique.length >= 2 ? [[name, unique.join(';')] as const] : [];
    }),
  );
};

const sameLook = (rules: string, otherRules: string, sameName: boolean) =>
  rules === otherRules && (sameName || rules.split(';').length >= 3);

/**
 * Classes this source styles exactly as a merged part styles one of its own, by declarations: the same class name with
 * two or more equal declarations, or any name with three or more. Foundations and a part named like the class are left
 * out: importing that part is the copy check's hint.
 */
export const repeatedPiecesOf = (source: string, parts: readonly MergedPart[]): RepeatedPiece[] => {
  const own = classRulesOf(source);

  if (!own.size) return [];

  return parts.flatMap(({ part, file }) => {
    if (part.startsWith('foundations/')) return [];

    const partName = part.split('/')[1] ?? part;
    const theirs = classRulesOf(readFileSync(file, 'utf8'));

    return [...own].flatMap(([name, rules]) =>
      name === partName
        ? []
        : [...theirs]
            .filter(
              ([otherName, otherRules]) => otherName !== partName && sameLook(rules, otherRules, otherName === name),
            )
            .slice(0, 1)
            .map(() => ({ name, part, partName })),
    );
  });
};
