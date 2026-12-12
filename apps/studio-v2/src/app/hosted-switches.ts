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

const SWITCH_VALUES = new InjectionToken<SwitchValues>('SWITCH_VALUES');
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
// component def's factory and setInput and writes signal inputs through SIGNAL. server/hosted-switches.test.mts fails
// when an Angular update breaks it.
const bind = (def: ComponentDef, factory: (type?: unknown) => object) => {
  const setInput = def.setInput;

  def.factory = (type) => {
    const instance = factory(type);
    const values = inject(SWITCH_VALUES, { optional: true });

    if (!values) return instance;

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
 * Makes every instance of `types` created under `switchValueProviders(values)` take `values` for the inputs it has,
 * over what its host binds; an input no value names keeps the host's binding.
 */
export const bindSwitchValues = (types: unknown[]) => {
  for (const type of types as DefinedComponent[]) {
    const def = type.ɵcmp;
    const factory = def?.factory ?? type.ɵfac;

    if (def && factory && !bound.has(def)) bind(def, factory);
  }
};

/**
 * The types that take the switch values: the direction's own components, and for a hosted direction also the host's
 * root, whose required inputs (sample data such as `titles`) only a switch value can fill.
 */
export const switchBindingTypesOf = (switchTypes: unknown[], hostRoot: unknown) =>
  hostRoot ? [...switchTypes, hostRoot] : switchTypes;

export const switchValueProviders = (values: SwitchValues) => [{ provide: SWITCH_VALUES, useValue: values }];
