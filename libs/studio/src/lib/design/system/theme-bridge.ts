import { ResolvedProduct } from './resolve-product';

const SURFACE_PREFIX = '--et-surface-';
const COLOR_SPACE = /\bin\s+[a-z][\w-]*(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/giu;
const BRIDGE_WORDS = new Set(['var', 'color-mix', 'transparent', 'currentcolor']);

/** The custom properties the product's `foundations` parts declare. */
export const foundationTokensOf = (product: Pick<ResolvedProduct, 'parts'>) =>
  new Set(
    product.parts
      .filter((part) => part.layer === 'foundations')
      .flatMap((part) => [part.source, part.cssSource ?? ''])
      .flatMap((text) => [...text.matchAll(/(--[\w-]+)['"]?\s*:/gu)].map((match) => match[1] ?? '')),
  );

const isBridgeValue = (value: string, tokens: Set<string>) => {
  const names = value.match(/--[\w-]+/gu) ?? [];
  const words = value
    .replace(/--[\w-]+/gu, ' ')
    .replace(COLOR_SPACE, ' ')
    .split(/[\s(),]+/u)
    .filter((word) => word !== '');

  return (
    names.length > 0 &&
    names.every((name) => tokens.has(name) || name.startsWith(SURFACE_PREFIX)) &&
    words.every((word) => BRIDGE_WORDS.has(word.toLowerCase()) || /^\d*\.?\d+%$/u.test(word))
  );
};

const withoutBridgeDeclarations = (body: string, tokens: Set<string>) =>
  body
    .split(';')
    .filter((declaration) => {
      const match = /^\s*--[\w-]+\s*:([\s\S]*)$/u.exec(declaration);

      return !match || !isBridgeValue(match[1] ?? '', tokens);
    })
    .join(';');

const themeBlocksReplaced = (css: string, tokens: Set<string>) => {
  let result = '';
  let index = 0;

  for (const match of css.matchAll(/@theme\b[^{;]*\{/gu)) {
    const start = (match.index ?? 0) + match[0].length;

    if (start <= index) continue;

    let depth = 1;
    let end = start;

    while (end < css.length && depth > 0) {
      if (css[end] === '{') depth++;
      if (css[end] === '}') depth--;
      end++;
    }

    const body = css.slice(start, end - 1);

    result += css.slice(index, start) + (body.includes('{') ? body : withoutBridgeDeclarations(body, tokens)) + '}';
    index = end;
  }

  return result + css.slice(index);
};

const normalizedStylesheetOf = (css: string, tokens: Set<string>) =>
  themeBlocksReplaced(css.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/@source\b[^;]*;/gu, ''), tokens)
    .replace(/;(\s*;)+/gu, ';')
    .replace(/\s+/gu, ' ')
    .trim();

const sidesOf = (patch: string) => {
  const before: string[] = [];
  const after: string[] = [];
  let inHunk = false;

  for (const line of patch.split('\n')) {
    if (line.startsWith('@@')) inHunk = true;
    else if (!inHunk || line.startsWith('\\')) continue;
    else if (line.startsWith('-')) before.push(line.slice(1));
    else if (line.startsWith('+')) after.push(line.slice(1));
    else {
      before.push(line.slice(1));
      after.push(line.slice(1));
    }
  }

  return { before: before.join('\n'), after: after.join('\n') };
};

/**
 * Whether a `git diff` patch of an app's global stylesheet changes only Tailwind `@source` lines and theme-bridge
 * entries: `@theme` custom properties whose value references only the product's foundation tokens and the SDK
 * `--et-surface-*` tokens, through `var()` and `color-mix()`. The patch needs the enclosing `@theme` block as context.
 */
export const changesOnlyThemeBridge = (options: { patch: string; tokens: Set<string> }) => {
  const { before, after } = sidesOf(options.patch);

  return normalizedStylesheetOf(before, options.tokens) === normalizedStylesheetOf(after, options.tokens);
};
