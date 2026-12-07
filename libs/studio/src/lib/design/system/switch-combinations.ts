export type SwitchValue = string | number | boolean;

export type SwitchCase = Record<string, SwitchValue>;

type Impossible = { when: Record<string, unknown>; reason: string };

type SwitchedPart = { switches?: Record<string, readonly SwitchValue[] | undefined>; impossible?: Impossible[] };

export type SwitchCombinations = {
  cases: SwitchCase[];
  impossible: { case: SwitchCase; reason: string }[];
  problems: string[];
};

const matches = (when: Record<string, unknown>, combination: SwitchCase) =>
  Object.entries(when).every(([name, value]) => combination[name] === value);

const problemsOf = (switches: Record<string, readonly SwitchValue[]>, impossible: Impossible[]) =>
  impossible.flatMap(({ when, reason }, index) => {
    const label = `impossible[${index}]`;
    const entries = Object.entries(when);

    return [
      ...(entries.length ? [] : [`${label} names no switch`]),
      ...(reason?.trim() ? [] : [`${label} gives no reason`]),
      ...entries.flatMap(([name, value]) => {
        const values = switches[name];

        if (!values) return [`${label} names "${name}", which is no switch of the part`];

        return values.includes(value as SwitchValue)
          ? []
          : [`${label} sets "${name}" to ${JSON.stringify(value)}, which is no value of that switch`];
      }),
    ];
  });

export const switchCombinationsOf = (part: SwitchedPart): SwitchCombinations => {
  const switches = Object.fromEntries(
    Object.entries(part.switches ?? {}).flatMap(([name, values]) =>
      values?.length ? [[name, [...new Set(values)]]] : [],
    ),
  );
  const impossible = part.impossible ?? [];
  const all = Object.entries(switches).reduce<SwitchCase[]>(
    (combinations, [name, values]) =>
      combinations.flatMap((combination) => values.map((value) => ({ ...combination, [name]: value }))),
    [{}],
  );
  const result: SwitchCombinations = { cases: [], impossible: [], problems: problemsOf(switches, impossible) };

  for (const combination of all) {
    const blocked = impossible.find(({ when }) => Object.keys(when).length && matches(when, combination));

    if (blocked) result.impossible.push({ case: combination, reason: blocked.reason });
    else result.cases.push(combination);
  }

  return result;
};
