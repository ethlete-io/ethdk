/** Pages that may be open at once: `run` waits for one, `spare` takes one only when it is free and nobody waits. */
export type PageSlots = {
  run: <T>(work: () => Promise<T>) => Promise<T>;
  spare: () => (() => void) | null;
};

/** @internal */
export const pageSlotsOf = (size: number): PageSlots => {
  let free = size;
  const waiting: (() => void)[] = [];
  const give = () => {
    const next = waiting.shift();

    if (next) next();
    else free++;
  };

  return {
    run: async (work) => {
      if (free > 0) free--;
      else await new Promise<void>((resolve) => waiting.push(resolve));

      try {
        return await work();
      } finally {
        give();
      }
    },
    spare: () => {
      if (free === 0 || waiting.length > 0) return null;

      free--;

      let given = false;

      return () => {
        if (given) return;

        given = true;
        give();
      };
    },
  };
};

/** @internal How many pages beyond its first one all draw jobs of this process may open at once. */
export const SPARE_PAGES_AT_ONCE = 8;

/**
 * The extra pages every draw job of this process shares. A job always has its first page; each further page it opens
 * at once takes one of these, and a job that finds none draws on the pages it has.
 */
export const sparePages = pageSlotsOf(SPARE_PAGES_AT_ONCE);
