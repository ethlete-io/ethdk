import { computed, linkedSignal } from '@angular/core';
import { widestReportedOf } from './case-frame.mjs';

/**
 * The shared frame width of a component's cases: each cell in `keys` reports its intrinsic width while it has no frame,
 * and `width` is the widest once all did. A new `signature` forgets the reports so the cells measure again.
 */
export const caseFrameGroupOf = ({ keys, signature }: { keys: () => readonly string[]; signature: () => unknown }) => {
  const reported = linkedSignal<unknown, ReadonlyMap<string, number>>({
    source: signature,
    computation: () => new Map(),
  });

  return {
    width: computed(() => widestReportedOf(reported(), keys())),
    report: (key: string, width: number) => {
      if (reported().get(key) !== width) reported.update((all) => new Map(all).set(key, width));
    },
  };
};
