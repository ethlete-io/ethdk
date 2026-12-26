export type ChartValueFormatter = (value: number) => string;

const DEFAULT_FRACTION_DIGITS = 3;
const MAX_FRACTION_DIGITS = 20;
const LOG_EPSILON = 1e-9;

const fractionDigitsOf = (step: number) => {
  const digits = -Math.floor(Math.log10(step) + LOG_EPSILON);

  return Math.min(MAX_FRACTION_DIGITS, Math.max(DEFAULT_FRACTION_DIGITS, digits));
};

export const resolveChartAxisValueFormatter = (
  custom: ChartValueFormatter | null,
  { locale, tickStep }: { locale: string; tickStep: number },
): ChartValueFormatter => {
  if (custom) return custom;

  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: fractionDigitsOf(tickStep) });

  return (value) => format.format(value);
};

export const resolveChartValueFormatter = (custom: ChartValueFormatter | null, locale: string) =>
  resolveChartAxisValueFormatter(custom, { locale, tickStep: 1 });
