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

type Switches = Readonly<Record<string, readonly unknown[]>>;

type SwitchState = Record<string, unknown>;

type HostSwitches = { own: Switches | null; host: Switches | null };

const drives = ({ own, host }: HostSwitches, key: string) =>
  !!own?.[key] && !!host?.[key] && own[key].length === host[key].length;

/**
 * The host values a sub-part's own switch values drive: an own switch the host also has, with as many values, sets the
 * host's switch to the value at the same place, so a part's `fehler: [false, true]` turns its page's `['aus', 'an']`.
 */
export const drivenHostValuesOf = (switches: HostSwitches, values: SwitchState): SwitchState =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const index = drives(switches, key) ? (switches.own?.[key]?.indexOf(value) ?? -1) : -1;

      return index >= 0 ? [[key, switches.host?.[key]?.[index]]] : [];
    }),
  );

const MAX_HOST_STATES = 64;

function* combinationsOf(entries: [string, readonly unknown[]][], state: SwitchState = {}): Generator<SwitchState> {
  const [first, ...rest] = entries;

  if (!first) {
    yield state;

    return;
  }

  for (const value of first[1]) yield* combinationsOf(rest, { ...state, [first[0]]: value });
}

/**
 * The first host state that shows the sub-part, such as an open dialog: the host's own start first, then each
 * combination of the host switches the part does not drive. Empty when the start shows it or no state does.
 */
export const shownHostStateOf = (switches: HostSwitches, shows: (state: SwitchState) => boolean): SwitchState => {
  const free = Object.entries(switches.host ?? {}).filter(([key]) => !drives(switches, key));

  if (!free.length || shows({})) return {};

  let tried = 0;
  for (const state of combinationsOf(free)) {
    if (++tried > MAX_HOST_STATES) break;
    if (shows(state)) return state;
  }

  return {};
};
