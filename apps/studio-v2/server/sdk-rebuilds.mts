import { lookupPart, sdkPartsNamedBy } from '../agent/part-lookup.mjs';
import type { DirectionFacts, PassFacts, ReadyFinding } from './ready-checks.mts';

const KEBAB_BOUNDARY = /([a-z0-9])([A-Z])/gu;

type SdkHit = { className: string | null; selector: string };

const camelOf = (kebab: string) => kebab.replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase());

const selectorNamesOf = (selector: string) =>
  [...selector.matchAll(/[A-Za-z][\w-]*/gu)].map(([token]) => token.replace(KEBAB_BOUNDARY, '$1-$2').toLowerCase());

const usesAny = (source: string, hits: readonly SdkHit[]) =>
  hits.some(({ selector }) =>
    selectorNamesOf(selector)
      .filter((name) => name.startsWith('et-'))
      .some((name) => new RegExp(`[<\\s[](?:${name}|${camelOf(name)})(?![\\w-])`, 'u').test(source)),
  );

const importOf = (hits: readonly SdkHit[]) => {
  const classes = [...new Set(hits.flatMap(({ className }) => className ?? []))];
  const tags = [...new Set(hits.map(({ selector }) => selector))].join(', ');

  return classes.length ? `import { ${classes.join(', ')} } from '@ethlete/components' (${tags})` : tags;
};

const sdkNamedBlockOf = (found: ReturnType<typeof lookupPart>): ReturnType<typeof sdkPartsNamedBy> =>
  found.kind === 'sdk'
    ? { hits: found.hits, via: found.via ?? null, maybe: null }
    : { hits: [], via: null, maybe: found.kind === 'missing' ? (found.maybe ?? null) : null };

const wordsOf = (words: readonly string[]) => words.map((word) => `„${word}“`).join(', ');

/**
 * A building block of the sketch that the SDK has (a page's `ready --blocks` entry, or the own part itself) refuses
 * every direction that draws it without that SDK part; a word that names an SDK part only sometimes is a hint.
 */
export const sdkRebuildFindingsOf = (directions: readonly DirectionFacts[], pass: PassFacts): ReadyFinding[] => {
  const sketch = pass.sketch;
  if (!sketch || pass.isSdk || pass.sdkOverride) return [];

  const target = sketch.json.target?.split('@')[0] ?? '';
  const [layer = '', ownName = ''] = target.split('/');
  const blocks =
    layer === 'pages' ? (sketch.json.blocks ?? []) : ['components', 'elements'].includes(layer) ? [target] : [];

  return blocks.flatMap((block): ReadyFinding[] => {
    const name = block.split('/')[1] ?? block;
    const isOwn = block === target;
    const { hits, via, maybe } = isOwn
      ? sdkPartsNamedBy(sketch.designRoot, sketch.product, name)
      : sdkNamedBlockOf(lookupPart(sketch.designRoot, sketch.product, name));

    if (hits.length) {
      const parts = via?.parts ?? [name];
      const why = via ? ` (${wordsOf(via.words)} im Namen)` : '';
      const base = isOwn
        ? `ein eigenes Teil ${ownName} nimmt es als Basis und zeichnet es darin`
        : `zeichne es oder ein eigenes Teil ${name}, das es als Basis nimmt`;

      return directions
        .filter(({ source }) => !usesAny(source, hits))
        .map(({ key }) => ({
          severity: 'block',
          message:
            `Richtung ${key}: der Baustein ${block} baut ${parts.map((part) => `components/${part}`).join(' oder ')} ` +
            `aus dem SDK nach${why} - ${base}: ${importOf(hits)}.`,
        }));
    }

    return maybe
      ? [
          {
            severity: 'hint',
            message:
              `Der Baustein ${block} ist vielleicht ${maybe.parts.map((part) => `components/${part}`).join(' oder ')} ` +
              `aus dem SDK (${wordsOf(maybe.words)} im Namen) - prüf mit lookup ${maybe.parts[0]}, ob es passt, ` +
              'und nimm es dann als Basis.',
          },
        ]
      : [];
  });
};
