import { SAMPLE_LABELS } from './axis-rows.mts';
import type { SampleInput } from './sample-values.ts';

export const sampleCasesOf = (sample: SampleInput, module: { default?: unknown }) => {
  const all = (module.default ?? {}) as Record<string, unknown>;
  const names = sample.cases ?? Object.keys(all);
  const missing = names.filter((name) => !(name in all));

  if (missing.length)
    throw new Error(`Beispieldaten: ${missing.join(', ')} fehlt in sample-data/${sample.records}.ts.`);

  const records = names.map((name) => {
    const value = all[name];
    if (typeof value === 'object' && value !== null) SAMPLE_LABELS.set(value, name);

    return value;
  });
  if (!sample.list) return records;

  SAMPLE_LABELS.set(records, `alle ${sample.records}`);

  return [records];
};
