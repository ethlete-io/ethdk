type LoadParamValue = string | number | boolean | null | undefined | readonly unknown[];

const sameValue = (a: LoadParamValue, b: LoadParamValue) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((item, index) => Object.is(item, b[index]))
    : Object.is(a, b);

/**
 * Whether two resource params of a direction load name the same load: equal primitives and arrays of equal items. A
 * fresh summary object of an unchanged direction then keeps the loaded module instead of loading it again.
 */
export const sameLoadParams = <T extends Record<string, LoadParamValue>>(a: T | undefined, b: T | undefined) =>
  a === b ||
  (!!a &&
    !!b &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((key) => sameValue(a[key], b[key])));

type PairSide = { entry?: string | null; changedAt?: string | null; themes: string[] };

/** The load params of a before/after pair: the entries, their change times and theme parts, or undefined without both entries. */
export const pairParamsOf = (before: PairSide, after: PairSide, changedAt: number) =>
  before.entry && after.entry
    ? {
        before: before.entry,
        beforeChangedAt: before.changedAt ? Date.parse(before.changedAt) : 0,
        beforeThemes: before.themes,
        after: after.entry,
        changedAt,
        afterThemes: after.themes,
      }
    : undefined;
