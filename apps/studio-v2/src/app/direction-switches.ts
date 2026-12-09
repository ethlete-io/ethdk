import { isSignal, reflectComponentType, Type } from '@angular/core';

export type DirectionSwitches = Readonly<Record<string, readonly unknown[]>>;

export type SwitchValues = Record<string, unknown>;

export const switchCombinationsOf = (switches: DirectionSwitches): SwitchValues[] =>
  Object.entries(switches).reduce<SwitchValues[]>(
    (combinations, [key, values]) =>
      combinations.flatMap((combination) => values.map((value) => ({ ...combination, [key]: value }))),
    [{}],
  );

export const startSwitchValuesOf = (switches: DirectionSwitches | null, defaults: SwitchValues): SwitchValues =>
  Object.fromEntries(
    Object.entries(switches ?? {}).map(([key, values]) => [
      key,
      key in defaults && values.includes(defaults[key]) ? defaults[key] : values[0],
    ]),
  );

export const inputValuesOf = (type: Type<unknown>, instance: unknown): SwitchValues =>
  Object.fromEntries(
    (reflectComponentType(type)?.inputs ?? []).flatMap(({ propName, templateName }) => {
      try {
        const value = (instance as Record<string, unknown>)[propName];

        return [[templateName, isSignal(value) ? value() : value]];
      } catch {
        return [];
      }
    }),
  );

export const switchLabelOf = (values: SwitchValues) =>
  Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

/** Problems of `switches` for components `types`: a key no type has as an input, a key without values. */
export const switchProblemsOf = (types: Type<unknown>[], switches: DirectionSwitches) => {
  const inputs = new Set(
    types.flatMap((type) => reflectComponentType(type)?.inputs.map(({ templateName }) => templateName) ?? []),
  );

  return Object.entries(switches).flatMap(([key, values]) => [
    ...(inputs.has(key) ? [] : [`${key} ist kein input() der Komponente`]),
    ...(Array.isArray(values) && values.length ? [] : [`${key} hat keine Werte`]),
  ]);
};

export const inputsOnly = (type: Type<unknown>, values: SwitchValues): SwitchValues => {
  const inputs = new Set(reflectComponentType(type)?.inputs.map(({ templateName }) => templateName) ?? []);

  return Object.fromEntries(Object.entries(values).filter(([key]) => inputs.has(key)));
};
