import type { DrawingDestination, SubPartDestination, SwitchDestination } from './drawing-sort.mts';

export const DESTINATION_USAGE = 'sub-part <layer>/<name> | switch <name>=<value> | <a>+<b> | none';

const valueOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const singleOf = (text: string, whole: string): SubPartDestination | SwitchDestination => {
  const [kind = '', ...rest] = text.trim().split(/\s+/u);
  const argument = rest.join(' ');
  const separator = argument.indexOf('=');
  if (kind === 'sub-part' && argument) return { kind: 'sub-part', part: argument };
  if (kind === 'switch' && separator > 0)
    return { kind: 'switch', switch: argument.slice(0, separator), value: valueOf(argument.slice(separator + 1)) };
  throw new Error(`--to ${JSON.stringify(whole)} names no destination: ${DESTINATION_USAGE}.`);
};

/** The destination a `sort --to` text names; null for `none`. Throws with the grammar when it names none. */
export const parseDestination = (text: string): DrawingDestination | null => {
  const trimmed = text.trim();
  if (trimmed === 'none') return null;
  const entries = trimmed.split('+');
  if (entries.length === 1) return singleOf(trimmed, text);
  return { kind: 'combination', of: entries.map((entry) => singleOf(entry, text)) };
};

const singleTextOf = (destination: SubPartDestination | SwitchDestination) =>
  destination.kind === 'sub-part'
    ? `sub-part ${destination.part}`
    : `switch ${destination.switch}=${typeof destination.value === 'string' ? destination.value : JSON.stringify(destination.value)}`;

/** The `sort --to` text of `destination`; `none` for an unsorted drawing. */
export const destinationTextOf = (destination: DrawingDestination | null): string =>
  !destination
    ? 'none'
    : destination.kind === 'combination'
      ? destination.of.map(singleTextOf).join('+')
      : singleTextOf(destination);
