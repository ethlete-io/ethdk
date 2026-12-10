import { Renderer2 } from '@angular/core';
import { STATE_INPUT } from './axis-rows.mjs';
import { DirectionSwitches } from './direction-switches';

export type StateTarget = { tag: string; attributes: [string, string][] };

type DebugGlobals = { ng?: { getOwningComponent?: (element: Element) => object | null } };

const STATE_VALUES = ['rest', 'hover', 'focus-visible', 'active'] as const;

const FORCE_ATTRIBUTE = 'data-et-force';

/** `switches` with the interaction switch Studio adds for a part's state target. */
export const withStateSwitch = (switches: DirectionSwitches | null, target: StateTarget | null) =>
  target && !switches?.[STATE_INPUT] ? { ...switches, [STATE_INPUT]: STATE_VALUES } : switches;

type ForcedState = { target: StateTarget; owners: readonly unknown[]; state: unknown; renderer: Renderer2 };

/**
 * Forces `state` on the click target `target` names inside `root`, among the elements drawn by a template of `owners`;
 * rest forces nothing. Needs Angular's dev-mode `ng` globals to tell the part's own elements from a child part's.
 */
export const forceStateTarget = (root: Element, forced: ForcedState) => {
  const { target, owners, state, renderer } = forced;
  const owner = (globalThis as DebugGlobals).ng?.getOwningComponent?.(root)?.constructor;
  const matches =
    root.localName === target.tag &&
    !!owner &&
    owners.includes(owner) &&
    target.attributes.every(([name, value]) => root.getAttribute(name) === value);

  if (matches && typeof state === 'string' && state !== 'rest') renderer.setAttribute(root, FORCE_ATTRIBUTE, state);
  else if (matches) renderer.removeAttribute(root, FORCE_ATTRIBUTE);

  for (const child of root.children) forceStateTarget(child, forced);
};
