import { computed, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, switchMap, tap, timer } from 'rxjs';

// Call it in an injection context: it subscribes until the caller is destroyed.
export const revealedCount = ({ total, step, start = step }: { total: () => number; step: number; start?: number }) => {
  const shown = signal(start);

  toObservable(computed(() => ({ count: shown(), total: total() })))
    .pipe(
      switchMap(({ count, total }) => (count < total ? timer(0).pipe(tap(() => shown.set(count + step))) : EMPTY)),
      takeUntilDestroyed(),
    )
    .subscribe();

  return shown.asReadonly();
};
