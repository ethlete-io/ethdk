type Samples = Record<string, unknown[]>;

/** The sample cases of the host's own inputs (such as the required `titles`) that the hosted part does not declare itself. */
export const hostOnlySamplesOf = (own: Samples, host: Samples): Samples =>
  Object.fromEntries(Object.entries(host).filter(([input]) => !(input in own)));

export const loadHostSamples = (
  load: (entry: string) => Promise<Samples>,
  entry: string,
  hostEntry: string | null,
): Promise<{ samples: Samples; hostSamples: Samples }> =>
  Promise.all([load(entry), hostEntry ? load(hostEntry) : Promise.resolve({})]).then(([own, host]) => ({
    samples: own,
    hostSamples: hostOnlySamplesOf(own, host),
  }));
