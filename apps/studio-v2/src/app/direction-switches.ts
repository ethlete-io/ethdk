import { reflectComponentType, Type } from '@angular/core';

export type DirectionSwitches = Readonly<Record<string, readonly unknown[]>>;

export type SwitchValues = Record<string, unknown>;

export const switchCombinationsOf = (switches: DirectionSwitches): SwitchValues[] =>
  Object.entries(switches).reduce<SwitchValues[]>(
    (combinations, [key, values]) =>
      combinations.flatMap((combination) => values.map((value) => ({ ...combination, [key]: value }))),
    [{}],
  );

export const firstSwitchValuesOf = (switches: DirectionSwitches | null): SwitchValues =>
  Object.fromEntries(Object.entries(switches ?? {}).map(([key, values]) => [key, values[0]]));

export const switchLabelOf = (values: SwitchValues) =>
  Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

export const switchProblemsOf = (type: Type<unknown>, switches: DirectionSwitches) => {
  const inputs = new Set(reflectComponentType(type)?.inputs.map(({ templateName }) => templateName) ?? []);

  return Object.entries(switches).flatMap(([key, values]) => [
    ...(inputs.has(key) ? [] : [`${key} ist kein input() der Komponente`]),
    ...(Array.isArray(values) && values.length ? [] : [`${key} hat keine Werte`]),
  ]);
};
