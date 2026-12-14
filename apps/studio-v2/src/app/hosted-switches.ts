import { inject, InjectionToken } from '@angular/core';
import { SIGNAL } from '@angular/core/primitives/signals';

type InputNode = { applyValueToInputSignal: (node: InputNode, value: unknown) => void };

type SetInputArgs = [instance: object, node: InputNode | null, value: unknown, publicName: string, privateName: string];

type ComponentDef = {
  inputs: Record<string, unknown>;
  factory: ((type?: unknown) => object) | null;
  setInput: ((...args: SetInputArgs) => void) | null;
};

type SwitchValues = Record<string, unknown>;

type DefinedComponent = { ɵcmp?: ComponentDef; ɵfac?: (type?: unknown) => object };

type ValueSets = { own: SwitchValues; host: SwitchValues };

const SWITCH_VALUES = new InjectionToken<ValueSets>('SWITCH_VALUES');
const valuesOfInstance = new WeakMap<object, SwitchValues>();
const bound = new WeakSet<ComponentDef>();

const privateNameOf = (def: ComponentDef, publicName: string) => {
  const input = def.inputs[publicName];

  return Array.isArray(input) ? String(input[0]) : typeof input === 'string' ? input : publicName;
};

const writeInput = (...[instance, node, value, , privateName]: SetInputArgs) => {
  if (node) node.applyValueToInputSignal(node, value);
  else (instance as Record<string, unknown>)[privateName] = value;
};

const inputNodeOf = (instance: object, privateName: string) =>
  ((instance as Record<string, Record<symbol, InputNode> | undefined>)[privateName]?.[SIGNAL] ??
    null) as InputNode | null;

// Workaround: Angular 22.2 has no public API to override an input a host template binds, so this patches the
// component def's factory and setInput and writes signal inputs through SIGNAL. hosted-switches.test.mts fails
// when an Angular update breaks it.
const bind = (def: ComponentDef, { factory, role }: { factory: (type?: unknown) => object; role: keyof ValueSets }) => {
  const setInput = def.setInput;

  def.factory = (type) => {
    const instance = factory(type);
    const valueSets = inject(SWITCH_VALUES, { optional: true });

    if (!valueSets) return instance;

    const values = valueSets[role];

    valuesOfInstance.set(instance, values);
    for (const [key, value] of Object.entries(values)) {
      if (!(key in def.inputs)) continue;

      const privateName = privateNameOf(def, key);

      writeInput(instance, inputNodeOf(instance, privateName), value, key, privateName);
    }

    return instance;
  };
  def.setInput = function (this: ComponentDef, ...[instance, node, value, publicName, privateName]: SetInputArgs) {
    const values = valuesOfInstance.get(instance);
    const args: SetInputArgs = [
      instance,
      node,
      values && publicName in values ? values[publicName] : value,
      publicName,
      privateName,
    ];

    if (setInput) setInput.apply(this, args);
    else writeInput(...args);
  };
  bound.add(def);
};

/** The component classes a module exports, default included. */
export const componentTypesOf = (module: Record<string, unknown>) =>
  Object.values(module).filter((value) => typeof value === 'function' && 'ɵcmp' in value);

/**
 * Makes every instance of `types` created under `switchValueProviders(values, hostValues)` take `values` for the inputs
 * it has, over what its host binds, and the instance of `hostRoot` take `hostValues` for its inputs, such as the
 * required sample data of a page. An input no value names keeps the host's binding.
 */
export const bindSwitchValues = (types: unknown[], hostRoot: unknown = null) => {
  for (const [type, role] of [...types.map((type) => [type, 'own'] as const), [hostRoot, 'host'] as const]) {
    const def = (type as DefinedComponent | null)?.ɵcmp;
    const factory = def?.factory ?? (type as DefinedComponent | null)?.ɵfac;

    if (def && factory && !bound.has(def)) bind(def, { factory, role });
  }
};

export const switchValueProviders = (values: SwitchValues, hostValues: SwitchValues = {}) => [
  { provide: SWITCH_VALUES, useValue: { own: values, host: hostValues } },
];
