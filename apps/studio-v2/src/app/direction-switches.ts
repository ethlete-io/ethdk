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

const inputNamesOf = (type: Type<unknown>) =>
  reflectComponentType(type)?.inputs.map(({ templateName }) => templateName) ?? [];

/**
 * Problems of `switches` for the drawn components `drawn`: a key no component has as an input, a key only a component
 * of `others` has (the switch reaches no drawn component, so it changes nothing), a key without values.
 */
export const switchProblemsOf = (
  { drawn: types, others = [] }: { drawn: Type<unknown>[]; others?: Type<unknown>[] },
  switches: DirectionSwitches,
) => {
  const inputs = new Set(types.flatMap(inputNamesOf));

  return Object.entries(switches).flatMap(([key, values]) => {
    const owners = others.filter((type) => !types.includes(type) && inputNamesOf(type).includes(key));

    return [
      ...(inputs.has(key)
        ? []
        : owners.length
          ? [
              `${key} ist ein input() von ${owners.map((type) => type.name).join(', ')}, aber die Zelle zeichnet ` +
                `${types.map((type) => type.name).join(', ')}: der Schalter ändert nichts. Gib dem gezeichneten ` +
                'Teil den input() oder zeichne die Komponente mit dem input() als Hauptkomponente.',
            ]
          : [
              `${key} ist kein input() der Komponente: deklariere ihn mit input() oder entferne die Verdrahtung ` +
                `(Beispieldaten: sample --part <layer>/<name> --input ${key} --remove, oder --rename <neuer Name>)`,
            ]),
      ...(Array.isArray(values) && values.length ? [] : [`${key} hat keine Werte`]),
    ];
  });
};

export const inputsOnly = (type: Type<unknown>, values: SwitchValues): SwitchValues => {
  const inputs = new Set(reflectComponentType(type)?.inputs.map(({ templateName }) => templateName) ?? []);

  return Object.fromEntries(Object.entries(values).filter(([key]) => inputs.has(key)));
};
