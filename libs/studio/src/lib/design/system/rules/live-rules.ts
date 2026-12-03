import { loadTypeScript, ts } from '../../lazy-typescript';
import { Problem } from '../problem';
import { Layer } from '../layers';
import { sourceFileOf } from '../ts-source';

const THEME_CLASS = /(?<![\w-])et-(surface|color)--([\w-]+)/gu;
const ANCHORED_DIALOG_CALL = /(?<![\w.$])anchoredDialog\s*\(/u;

export const ANCHORED_DIALOG_PART = 'components/anchored-dialog';

const PROSE_MIN_WORDS = 8;
const TEXT_RUN = />([^<>]+)(?=<|$)/gu;

const lineAt = (source: string, index: number) => source.slice(0, index).split('\n').length;

const themeClassFixOf = (kind: string, name: string) =>
  kind === 'surface'
    ? `take the surface from the scope instead: data-et-auto-surface for a raised or floating area`
    : `read the --et-tone-* tokens of the inherited colour theme instead, set by etProvideColor on an ancestor; pick a semantic colour by its theme type, never by the name "${name}"`;

/** An `et-surface--*` or `et-color--*` class in a design file outside foundations: a part takes its theme from its scope. */
export const themeClassesOf = (options: { file: string; source: string; layer: Layer | null }): Problem[] => {
  const { file, source, layer } = options;

  if (layer === 'foundations') return [];

  return [...source.matchAll(THEME_CLASS)].map((match) => ({
    rule: 'THEME-CLASS',
    file,
    message: `line ${lineAt(source, match.index)}: \`${match[0]}\` names a theme - ${themeClassFixOf(match[1] ?? '', match[2] ?? '')}`,
  }));
};

/** A page that calls `anchoredDialog()` while the product has a part for it: a page embeds the part. */
export const pageAnchoredDialogsOf = (options: {
  file: string;
  source: string;
  layer: Layer | null;
  partKeys: readonly string[];
}): Problem[] => {
  const { file, source, layer, partKeys } = options;
  const match = ANCHORED_DIALOG_CALL.exec(source);

  if (layer !== 'pages' || !match || !partKeys.includes(ANCHORED_DIALOG_PART)) return [];

  return [
    {
      rule: 'PAGE-ANCHORED-DIALOG',
      file,
      message: `line ${lineAt(source, match.index)}: a page calls anchoredDialog() - embed the ${ANCHORED_DIALOG_PART} part instead, so the popover keeps one look across pages`,
    },
  ];
};

const htmlChunksOf = (source: string): ts.Node[] => {
  const chunks: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    if (loadTypeScript().isTaggedTemplateExpression(node) && node.tag.getText() === 'html') {
      const { template } = node;

      chunks.push(
        ...(loadTypeScript().isNoSubstitutionTemplateLiteral(template)
          ? [template]
          : [template.head, ...template.templateSpans.map((span) => span.literal)]),
      );
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(sourceFileOf(source));

  return chunks;
};

const wordCountOf = (text: string) => text.split(/\s+/u).filter((word) => /\p{L}/u.test(word)).length;

/**
 * A sentence in the markup an `html` template of a foundation draws: its drawing keeps short labels, the variant note
 * explains. Other layers draw product copy, which may be a sentence.
 */
export const proseInDrawingOf = (options: { file: string; source: string; layer: Layer | null }): Problem[] => {
  const { file, source, layer } = options;

  if (layer !== 'foundations') return [];

  return htmlChunksOf(source).flatMap((chunk) =>
    [...chunk.getText().matchAll(TEXT_RUN)]
      .filter((match) => wordCountOf(match[1] ?? '') >= PROSE_MIN_WORDS)
      .map((match) => {
        const text = (match[1] ?? '').trim().replace(/\s+/gu, ' ');

        return {
          rule: 'PROSE-IN-DRAWING',
          file,
          message: `line ${lineAt(source, chunk.getStart() + match.index)}: "${text.slice(0, 40)}…" is a sentence in the drawing - keep a short label of at most ${PROSE_MIN_WORDS - 1} words and put the explanation in the variant note`,
        };
      }),
  );
};
