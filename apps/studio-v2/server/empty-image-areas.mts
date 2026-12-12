import { agentCommandOf } from './agent-line.mts';
import type { SampleSet } from './sample-sets.mts';
import { cssOf, declarationValueOf, templatesOf } from './source-css.mts';

const VOID_TAGS = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'col']);
const IMAGE_TAGS = new Set(['img', 'picture', 'video', 'svg', 'canvas', 'object', 'iframe', 'embed']);
const SQUARE_RATIO = /^1(?:\s*\/\s*1)?$/u;
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gu;

export type EmptyImageArea = { className: string; ratio: string; markup: string };

/** The classes whose rule gives the box an image shape (an aspect ratio, not square) and paints no image itself. */
const imageShapedClassesOf = (css: readonly string[]) => {
  const ratios = new Map<string, string>();
  const painted = new Set<string>();

  for (const block of css) {
    for (const rule of block.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
      const [, selectorList = '', body = ''] = rule;
      const declarations = body.split(';');
      const ratio = declarations
        .filter((declaration) => declaration.trim().startsWith('aspect-ratio'))
        .map((declaration) => declarationValueOf(declaration)?.trim() ?? '')
        .at(-1);
      const paints = /url\(/u.test(body);

      for (const selector of selectorList.split(',')) {
        const last =
          selector
            .trim()
            .split(/[\s>+~]+/u)
            .at(-1) ?? '';
        const own = /^\.([\w-]+)$/u.exec(last)?.[1];
        if (!own) continue;
        if (paints) painted.add(own);
        if (ratio && !SQUARE_RATIO.test(ratio)) ratios.set(own, ratio);
      }
    }
  }

  return new Map([...ratios].filter(([className, ratio]) => ratio && !painted.has(className)));
};

type OpenElement = { tag: string; shaped: string | null; filled: boolean };

/** The image-shaped boxes of a template that hold no image: no img, picture, svg, background or component inside. */
export const emptyImageAreasOf = (source: string): EmptyImageArea[] => {
  const shaped = imageShapedClassesOf(cssOf(source));
  if (!shaped.size) return [];

  const found = new Map<string, EmptyImageArea>();
  const record = ({ tag, shaped: className, filled }: OpenElement) => {
    if (className && !filled && !found.has(className))
      found.set(className, { className, ratio: shaped.get(className) ?? '', markup: `<${tag} class="${className}">` });
  };

  for (const template of templatesOf(source)) {
    const stack: OpenElement[] = [];

    for (const [, closing, rawTag = '', rawAttributes = '', selfClosing] of template.matchAll(TAG)) {
      const tag = rawTag.toLowerCase();
      if (!rawTag) continue;

      if (closing) {
        while (stack.length) {
          const element = stack.pop();
          if (element) record(element);
          if (element?.tag === tag) break;
        }
        continue;
      }

      const classes = /\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/u.exec(rawAttributes);
      const shapedClass = (classes?.[1] ?? classes?.[2] ?? '').split(/\s+/u).find((name) => shaped.has(name)) ?? null;
      const fillsParents = IMAGE_TAGS.has(tag) || tag.includes('-');
      const paintsItself = /background|ngStyle|\[style\]|\bsrc\b/iu.test(rawAttributes);

      if (fillsParents) for (const open of stack) open.filled = true;

      const element: OpenElement = { tag, shaped: shapedClass, filled: paintsItself || fillsParents };

      if (VOID_TAGS.has(tag) || selfClosing) record(element);
      else stack.push(element);
    }

    for (const element of stack) record(element);
  }

  return [...found.values()];
};

/** The ready refusals for the empty image areas of a direction when the product has sample data with images. */
export const emptyImageAreaMessagesOf = (
  source: string,
  options: { product: string; part: string; sets: readonly SampleSet[] },
): string[] => {
  const [set] = options.sets;
  if (!set) return [];

  const command = agentCommandOf();
  const areas = emptyImageAreasOf(source);

  return areas.map(
    ({ className, ratio, markup }) =>
      `empty image area .${className} (aspect-ratio ${ratio}, ${markup}) holds no image, but ${options.product} has ` +
      `sample data with images: sample-data/${set.records}.ts, ${set.names.length} ${set.shape} records with ` +
      `${set.imageFields.join(', ')}. Wire it: ${command} sample --product ${options.product} --records ${set.records} ` +
      `--shape ${set.shape} --name ${set.names[0]} --part ${options.part} --input <name> [--as-list], declare the input as ` +
      `input.required<${set.shape}>() (${set.shape}[] with --as-list) with import type { ${set.shape} } from '@samples', ` +
      `and render its ${set.imageFields.join(' / ')} as an <img [src]> inside .${className}; ready refuses an empty image area.`,
  );
};
