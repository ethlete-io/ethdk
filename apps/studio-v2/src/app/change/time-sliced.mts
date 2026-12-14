import { Observable } from 'rxjs';

/**
 * Runs `run` over `items` in slices of about `budget` ms, each in its own macrotask, and emits each slice's results,
 * so a long list of synchronous work leaves the page responsive between slices. Unsubscribing stops the next slice.
 */
export const timeSliced = <T, R>(items: readonly T[], run: (item: T) => R, budget = 40) =>
  new Observable<R[]>((subscriber) => {
    let index = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const slice = () => {
      const started = performance.now();
      const results: R[] = [];

      try {
        do results.push(run(items[index++] as T));
        while (index < items.length && performance.now() - started < budget);
      } catch (error) {
        subscriber.error(error);

        return;
      }

      subscriber.next(results);

      if (subscriber.closed) return;
      if (index < items.length) timer = setTimeout(slice);
      else subscriber.complete();
    };

    if (items.length) timer = setTimeout(slice);
    else subscriber.complete();

    return () => clearTimeout(timer);
  });

export const batchesOf = <T,>(items: readonly T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/** Cases compared per slice: one, so no task holds more than a single case's snapshots. */
export const COMPARE_BATCH = 1;
