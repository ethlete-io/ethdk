import { loadavg } from 'os';
import { physicalCoresOf } from '../physical-cores';

/** The answer of a check that could not run: why it could not, never a pass or a fail. */
export type NoVerdict = { noVerdict: string };

export const noVerdictOf = (why: string): NoVerdict => ({ noVerdict: why });

export const isNoVerdict = (value: unknown): value is NoVerdict =>
  typeof value === 'object' && value !== null && typeof (value as Partial<NoVerdict>).noVerdict === 'string';

/** The line a command prints for `result` about `subject`, telling the reader to run it again. */
export const noVerdictLineOf = (subject: string, result: NoVerdict) =>
  `${subject}: no verdict - ${result.noVerdict}, retry`;

const MAX_LOAD_FACTOR = 8;

const currentLoad = () => {
  const quota = Number(process.env['RR_CPUS']);
  const physicalCores = physicalCoresOf();
  const cores = Number.isFinite(quota) && quota > 0 ? Math.min(physicalCores, quota) : physicalCores;

  return { avg1: loadavg()[0] ?? 0, cores };
};

/** `ms` stretched by how far the machine load exceeds the available cores, bounded between 1 and 8 times `ms`. */
export const loadScaledMs = (ms: number, load = currentLoad()) =>
  Math.round(ms * Math.min(MAX_LOAD_FACTOR, Math.max(1, load.avg1 / (load.cores > 0 ? load.cores : 1))));
