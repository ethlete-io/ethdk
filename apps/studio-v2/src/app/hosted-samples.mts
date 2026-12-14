type Samples = Record<string, unknown[]>;

/**
 * The sample values the host's root starts with, from its own samples. Every host needs them: the parent of a sub-part
 * and the user a change previews its part in, such as a list whose required `orders` its card never declares. They
 * go to the host's root only, so a part input of the same name keeps the part's own value.
 */
export const hostStartValuesOf = (hostSamples: Samples) =>
  Object.fromEntries(
    Object.entries(hostSamples).flatMap(([input, values]) => (values.length ? [[input, values[0]]] : [])),
  );

export const loadHostSamples = (
  load: (entry: string) => Promise<Samples>,
  entry: string,
  hostEntry: string | null,
): Promise<{ samples: Samples; hostSamples: Samples }> =>
  Promise.all([load(entry), hostEntry ? load(hostEntry) : Promise.resolve({})]).then(([own, host]) => ({
    samples: own,
    hostSamples: host,
  }));
