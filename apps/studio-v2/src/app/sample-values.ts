import { SAMPLE_LABELS, sampleLabelOf } from './axis-rows.mjs';

/**
 * One part input Studio feeds from the product's sample data. `entry` is the records file, `cases` the record names
 * in case order; null takes every record in file order.
 */
export type SampleInput = {
  input: string;
  shape: string;
  records: string;
  entry: string;
  version: number;
  cases: string[] | null;
};
export type PartSamplesReply = { inputs: SampleInput[]; problems: string[] };
export type SampleSwitches = Record<string, unknown[]>;

export const switchValueLabelOf = (value: unknown) => sampleLabelOf(value) ?? String(value);

export const sampleStartOf = (samples: SampleSwitches) =>
  Object.fromEntries(Object.entries(samples).flatMap(([input, values]) => (values.length ? [[input, values[0]]] : [])));

const recordsOf = (sample: SampleInput, module: { default?: unknown }) => {
  const all = (module.default ?? {}) as Record<string, unknown>;
  const names = sample.cases ?? Object.keys(all);
  const missing = names.filter((name) => !(name in all));

  if (missing.length)
    throw new Error(`Beispieldaten: ${missing.join(', ')} fehlt in sample-data/${sample.records}.ts.`);

  return names.map((name) => {
    const value = all[name];
    if (typeof value === 'object' && value !== null) SAMPLE_LABELS.set(value, name);

    return value;
  });
};

export const loadSampleSwitches = (entry: string): Promise<SampleSwitches> =>
  fetch(`/api/product-samples?entry=${encodeURIComponent(entry)}`)
    .then((response) => {
      if (!response.ok) throw new Error(`Beispieldaten nicht lesbar: ${response.status}`);

      return response.json() as Promise<PartSamplesReply>;
    })
    .then(({ inputs, problems }) => {
      if (problems.length) throw new Error(problems.join(' '));

      return Promise.all(
        inputs.map((sample) =>
          (import(/* @vite-ignore */ `/@fs${sample.entry}?t=${sample.version}`) as Promise<{ default?: unknown }>).then(
            (module) => [sample.input, recordsOf(sample, module)] as const,
          ),
        ),
      );
    })
    .then((entries) => Object.fromEntries(entries));
