import type { SampleInput } from './sample-values.ts';

export const sampleCasesOf = (sample: SampleInput, module: { default?: unknown }, labels: WeakMap<object, string>) => {
  const all = (module.default ?? {}) as Record<string, unknown>;
  const names = sample.cases ?? Object.keys(all);
  const missing = names.filter((name) => !(name in all));

  if (missing.length)
    throw new Error(`Beispieldaten: ${missing.join(', ')} fehlt in sample-data/${sample.records}.ts.`);

  const records = names.map((name) => {
    const value = all[name];
    if (typeof value === 'object' && value !== null) labels.set(value, name);

    return value;
  });
  if (!sample.list) return records;

  labels.set(records, `alle ${sample.records}`);

  return [records];
};
