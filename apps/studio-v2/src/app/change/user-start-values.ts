import { DirectionSwitches, startSwitchValuesOf, SwitchValues } from '../direction-switches';
import { loadSampleSwitches } from '../sample-values';

/** The values a user part starts at in its own case view: the first of each switch and of each sample input. */
export const loadUserStartValues = (entry: string): Promise<SwitchValues> =>
  Promise.all([
    (import(/* @vite-ignore */ `/@fs${entry}`) as Promise<{ switches?: DirectionSwitches }>).then(
      (module) => module.switches ?? {},
      () => ({}),
    ),
    loadSampleSwitches(entry).catch(() => ({})),
  ]).then(([switches, samples]) => startSwitchValuesOf({ ...switches, ...samples }, {}));
