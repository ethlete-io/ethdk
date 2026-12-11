import { SAMPLE_LABELS, sampleLabelOf } from './axis-rows.mjs';
import { sampleCasesOf } from './sample-cases.mjs';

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
  list: boolean;
};
export type PartSamplesReply = { inputs: SampleInput[]; problems: string[] };
export type SampleSwitches = Record<string, unknown[]>;

export const switchValueLabelOf = (value: unknown) => sampleLabelOf(value) ?? String(value);

export const sampleStartOf = (samples: SampleSwitches) =>
  Object.fromEntries(Object.entries(samples).flatMap(([input, values]) => (values.length ? [[input, values[0]]] : [])));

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
            (module) => [sample.input, sampleCasesOf(sample, module, SAMPLE_LABELS)] as const,
          ),
        ),
      );
    })
    .then((entries) => Object.fromEntries(entries));
