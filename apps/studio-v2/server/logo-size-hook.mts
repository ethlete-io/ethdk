const HOST_BLOCK = /:host(?:\([^)]*\))?\s*\{([^}]*)\}/gu;
const SIZING_DECLARATION = /(?:^|[;{\s])(?:height|width|font-size|--logo-size|--logo-height|--logo-width)\s*:/u;
const SIZE_INPUT = /\b(?:size|height|width)\s*=\s*input(?:\.required)?\s*[<(]|@Input\(\)\s*(?:size|height|width)\b/u;

/** True when a logo piece can be sized by its user: a size input, or a `:host` rule that takes its size from the container or a variable. */
export const logoHasSizeHook = (source: string): boolean =>
  SIZE_INPUT.test(source) || [...source.matchAll(HOST_BLOCK)].some(([, body]) => SIZING_DECLARATION.test(body ?? ''));
