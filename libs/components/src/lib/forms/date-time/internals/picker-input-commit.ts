export type PickerCommitOptions = {
  /** The committed value as the field renders it, or `''` while there is none. */
  displayValue: string;
  /** Whether the field currently holds text that did not parse. */
  parseError: boolean;
  /** `false` while the control is disabled or readonly. */
  interactive: boolean;
  /** The control's own parse rules; `null` when the text does not parse. */
  parse: (raw: string) => Date | null;
};

/**
 * What one resolved commit writes. `parsed` is the instant to commit; while it is `null` the
 * control keeps `text` in the field instead.
 */
export type PickerCommitOutcome = {
  parsed: Date | null;
  text: string;
};

/**
 * Decides what one blur or Enter commit of `raw` does. Returns `null` when the commit must not
 * run at all: a disabled or readonly control never commits, and neither does a field whose text
 * still matches what the control renders.
 */
export const resolvePickerCommit = (raw: string, options: PickerCommitOptions): PickerCommitOutcome | null => {
  if (!options.interactive) {
    return null;
  }

  // an unparseable field renders no display value, so erasing it arrives here as
  // `raw === displayValue` - it must still run, or `parseError` stays latched under an empty field
  if (raw === options.displayValue && !options.parseError) {
    return null;
  }

  if (!raw.trim()) {
    return { parsed: null, text: '' };
  }

  const parsed = options.parse(raw);

  return { parsed, text: parsed === null ? raw : '' };
};

export type TypedCommitOptions = Pick<PickerCommitOptions, 'displayValue' | 'interactive' | 'parse'> & {
  /** Renders a parsed date the way the field shows it. */
  format: (parsed: Date) => string | null;
};

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

const withoutZeroPadding = (text: string) => text.replace(/\b0(?=\d\D)/g, '');

const withoutLeadingZeros = (text: string) => text.replace(/\b0(?=\d)/g, '');

const canTakeAnotherDigit = (text: string, { parse, format }: Pick<TypedCommitOptions, 'parse' | 'format'>) =>
  DIGITS.some((digit) => {
    const grown = parse(text + digit);

    return grown !== null && withoutLeadingZeros(format(grown) ?? '') === withoutLeadingZeros(text + digit);
  });

/**
 * Decides what one keystroke commits: the parsed date once `raw` reads as the field renders it and no
 * further digit could belong to it, else `null`. Under `yyyy-M-d`, `2026-7-1` waits as it can still
 * become `2026-7-16`. Only a number with text after it may drop its zero padding (`7/4/2026`).
 */
export const resolveTypedCommit = (raw: string, options: TypedCommitOptions): Date | null => {
  const text = raw.trim();

  if (!options.interactive || !text || text === options.displayValue) {
    return null;
  }

  const parsed = options.parse(text);

  if (parsed === null || withoutZeroPadding(options.format(parsed) ?? '') !== withoutZeroPadding(text)) {
    return null;
  }

  return canTakeAnotherDigit(text, options) ? null : parsed;
};
