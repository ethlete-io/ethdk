import { isSignal } from '@angular/core';

type DebugApi = {
  getComponent?: (element: Element) => object | null;
  getDirectives?: (element: Element) => object[];
};

const MAX_LENGTH = 400;

const isPlain = (value: unknown): boolean => {
  if (value === null || typeof value !== 'object') return !['function', 'symbol', 'bigint'].includes(typeof value);
  if (Array.isArray(value)) return value.every(isPlain);

  return Object.getPrototypeOf(value) === Object.prototype && Object.values(value).every(isPlain);
};

/** The rendered values of the inputs `names` on the SDK element `target` as one text; '' when they cannot be compared with those of another element. */
export const sdkSettingsOf = (target: Element, names: readonly string[]) => {
  const { getComponent, getDirectives } = (globalThis as { ng?: DebugApi }).ng ?? {};
  const component = getComponent?.(target);
  if (!component || !getDirectives) return '';
  const hosts = [component, ...getDirectives(target)] as Record<string, unknown>[];
  const settings = names.flatMap((name) =>
    hosts
      .filter((host) => name in host)
      .map((host) => {
        const value = host[name];

        return [name, isSignal(value) ? value() : value] as const;
      }),
  );
  const isComplete = names.every((name) => !target.hasAttribute(name) || settings.some(([known]) => known === name));
  if (!isComplete || !settings.every(([, value]) => isPlain(value))) return '';
  const text = JSON.stringify([component.constructor.name, settings.map(([name, value]) => [name, value ?? null])]);

  return text.length > MAX_LENGTH ? '' : text;
};
