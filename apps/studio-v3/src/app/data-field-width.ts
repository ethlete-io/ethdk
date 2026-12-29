const SHORT = 6;
const MIDDLE = 14;

/** The class for the least width of a data field, by its longest value. */
export const dataFieldWidthOf = (values: readonly (string | undefined)[]) => {
  const longest = Math.max(0, ...values.map((value) => value?.length ?? 0));
  if (longest > MIDDLE) return 'min-w-48';

  return longest > 0 && longest <= SHORT ? 'min-w-24' : 'min-w-36';
};
