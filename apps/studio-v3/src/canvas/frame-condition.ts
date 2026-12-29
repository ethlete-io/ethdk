/* eslint-disable ethlete/no-dom-query -- the parts stand in the agent's own markup; no Angular query sees them */
import { isSignal } from '@angular/core';
import { FrameCondition } from '../app/studio-state';
import { inputNodeOf } from './component-trial';

type DebugApi = { getComponent?: (element: Element) => object | null };

const setMember = (owner: object, [name, value]: [string, unknown]) => {
  if (!(name in owner)) return false;
  const member: unknown = Reflect.get(owner, name);
  if (!isSignal(member)) return typeof member !== 'function' && Reflect.set(owner, name, value);
  const input = inputNodeOf(owner, name);
  if (input) {
    input.applyValueToInputSignal(input, value);

    return true;
  }
  if (!('set' in member) || typeof member.set !== 'function') return false;
  member.set(value);

  return true;
};

/** Holds a page in a condition: gives each instance its members once, also one that is drawn later. */
export const frameConditionOf = ({ members, parts }: FrameCondition) => {
  let done = new WeakSet<object>();
  const missing = new Set<string>();

  return {
    /** Lets the next `apply` set every member again: a press may have written one. */
    renew: () => {
      done = new WeakSet();
    },
    missing: () => [...missing],
    apply: (host: HTMLElement, page: object) => {
      const { ng } = globalThis as { ng?: DebugApi };
      let isChanged = false;
      const give = (owner: object, { own, at }: { own: FrameCondition['members']; at: string }) => {
        if (done.has(owner)) return;
        done.add(owner);
        for (const member of Object.entries(own)) {
          if (setMember(owner, member)) isChanged = true;
          else missing.add(`${member[0]} (${at})`);
        }
      };
      give(page, { own: members, at: 'Seite' });
      for (const { attribute, members: own } of parts)
        for (const element of host.querySelectorAll(`[${attribute}]`)) {
          const part = ng?.getComponent?.(element);
          if (part) give(part, { own, at: attribute });
        }

      return isChanged;
    },
  };
};
