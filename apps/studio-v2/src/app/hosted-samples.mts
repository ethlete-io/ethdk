type Samples = Record<string, unknown[]>;

/** The sample cases of the host's own inputs (such as the required `titles`) that the hosted part does not declare itself. */
export const hostOnlySamplesOf = (own: Samples, host: Samples): Samples =>
  Object.fromEntries(Object.entries(host).filter(([input]) => !(input in own)));

/**
 * The host-only sample values a hosted cell starts with. Every host needs them: the parent of a sub-part and the user
 * a change previews its part in, such as a list whose required `orders` its card never declares.
 */
export const hostStartValuesOf = (
  host: { entry: string } | null,
  { switchTypes, hostSamples }: { switchTypes: unknown[] | null; hostSamples: Samples },
) =>
  switchTypes && host
    ? Object.fromEntries(
        Object.entries(hostSamples).flatMap(([input, values]) => (values.length ? [[input, values[0]]] : [])),
      )
    : {};

export const loadHostSamples = (
  load: (entry: string) => Promise<Samples>,
  entry: string,
  hostEntry: string | null,
): Promise<{ samples: Samples; hostSamples: Samples }> =>
  Promise.all([load(entry), hostEntry ? load(hostEntry) : Promise.resolve({})]).then(([own, host]) => ({
    samples: own,
    hostSamples: hostOnlySamplesOf(own, host),
  }));
