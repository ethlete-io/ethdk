import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { serialized } from './queue.mjs';
import { START_PAGE_ID } from './page.mjs';
import { namesTurnOf } from './split-names-turn.mjs';
import { finishedSplitOf } from './split-start-page.mjs';
import { statesTurnOf, statesWriteOf } from './states-turn.mjs';
import { writeProduct } from './product-write.mjs';
import { askedIn, hasUnnamed, standingSplitOf, writeNames } from './split-names-write.mjs';

const POLL_MS = 200;
const WAITS = Symbol('waits');

/**
 * The better names after a pick, one turn per product folder beside every chat: `start` asks for them and
 * writes them once `handed` settled and `isTurnOpen()` is false, then calls `onWritten`; `keepBefore` and `keep` (with the `next` and `remove` it wrote) run right before and after the write, in its queue. `picked` is what `adoptOption` returned.
 * A turn that starts while another one is open takes over what that one still had to name; a pick that brings nothing to name leaves it alone.
 * What an answer calls one thing but cannot become one is asked for once more.
 * The components `created` by the pick get the drawings of their states after that, under their final names and in a turn of their own.
 * `stop` drops both, `seen` too when a picked start page got a newer round. After a turn that brings no names, no id is left
 * from a CSS class and no input ends in a number. `running` holds what a stop of the app has to stop, `tracked` runs a write that such a stop waits for.
 */
export function namesAfterPickOf({ spawnOf, timeoutMs, running, tracked, onRenamed = () => undefined }) {
  const turns = new Map();
  const opened = new Set();
  const writing = new Set();
  /** Per folder the keys of the components whose states nobody was asked for yet. */
  const undrawn = new Map();
  const drawing = new Map();
  const stopNames = (folder) => turns.get(folder)?.stop();
  const stop = (folder) => {
    undrawn.delete(folder);
    stopNames(folder);
    drawing.get(folder)?.stop();
  };

  /** Runs `write` in the queue of the product once nobody works on it; undefined when it was stopped before. */
  const whenFree = async (folder, { isTurnOpen }, isStopped, write) => {
    let result = WAITS;
    while (result === WAITS) {
      while (!isStopped() && (await isTurnOpen())) await delay(POLL_MS);
      if (isStopped()) return undefined;
      // A message queued before this write opens its turn first, so only the check inside the queue counts.
      result = await tracked(() => serialized(folder, async () => ((await isTurnOpen()) ? WAITS : write())));
    }

    return result;
  };
  const asWrite = async (folder, { keepBefore = () => undefined }, write) => {
    await keepBefore();
    writing.add(folder);
    try {
      return await write();
    } finally {
      writing.delete(folder);
    }
  };

  const draw = (folder, request) => {
    if (!undrawn.get(folder)?.size || turns.has(folder) || drawing.has(folder)) return;
    const { productId, onWritten, keep = () => undefined } = request;
    let isStopped = false;
    let asked = null;
    const turn = {
      stop: () => {
        isStopped = true;
        end();
        asked?.stop();
      },
    };
    const end = () => {
      running.delete(turn);
      if (drawing.get(folder) === turn) drawing.delete(folder);
    };
    const run = async () => {
      const keys = await whenFree(
        folder,
        request,
        () => isStopped,
        () => {
          const wanted = [...(undrawn.get(folder) ?? [])];
          if (!isStopped) asked = statesTurnOf(folder, wanted, { spawn: spawnOf() });

          return wanted;
        },
      );
      if (!asked) return;
      const answer = await asked.done;
      if (isStopped) return;
      if (answer.reason) console.error(`Studio v3: states of ${productId}: ${answer.reason}`);
      const wrote = await whenFree(
        folder,
        request,
        () => isStopped,
        async () => {
          if (isStopped) return false;
          const { next, settled } = statesWriteOf(folder, answer);
          const left = undrawn.get(folder);
          for (const key of keys) if (settled.includes(key) || !existsSync(join(folder, key))) left?.delete(key);
          if (!Object.keys(next).length) return false;
          await asWrite(folder, request, async () => {
            await writeProduct(folder, { next });
            await keep({ next, remove: [] });
          });

          return true;
        },
      );
      console.info(`Studio v3: states of ${productId} after ${answer.turnMs} ms: ${wrote ? 'drawn' : 'none'}`);
      if (wrote && !isStopped) await onWritten();
    };
    drawing.set(folder, turn);
    running.add(turn);
    void run().then(
      () => {
        end();
        if (!isStopped) draw(folder, request);
      },
      (error) => {
        end();
        undrawn.delete(folder);
        console.error(`Studio v3: states of ${productId}: ${error.message}`);
      },
    );
  };
  const renameUndrawn = (folder, renamed) => {
    const keys = undrawn.get(folder);
    if (keys) undrawn.set(folder, new Set([...keys].map((key) => (renamed[key] ? `components/${renamed[key]}` : key))));
  };

  const begin = (folder, { split, round = null, open }, request) => {
    const { productId, handed, onWritten, keep = () => undefined } = request;
    const asked = namesTurnOf(split, { spawn: spawnOf(), timeoutMs });
    let isStopped = false;
    const own = askedIn(split);
    const later = new Map([...open].filter(([key]) => !own.has(key)));
    const turn = {
      round,
      split,
      open: new Map([...later, ...own]),
      written: null,
      stop: () => {
        isStopped = true;
        end();
        asked.stop();
      },
    };
    const end = () => {
      running.delete(turn);
      if (turns.get(folder) === turn) turns.delete(folder);
    };
    const write = async () => {
      const { reason, turnMs, ...asking } = await asked.done;
      if (isStopped) return;
      if (reason) console.error(`Studio v3: names of ${productId} after ${turnMs} ms: ${reason}`);
      const answer = asking.answer ?? { names: {} };
      const finished = asking.finished ?? finishedSplitOf(split, answer);
      await handed;
      let state = null;
      let renamed = {};
      const wrote = Promise.withResolvers();
      const isDropped = () => {
        if (!isStopped) turn.written = wrote.promise;

        return isStopped;
      };
      const writeKept = async () => {
        const isRenaming = Object.keys(finished.renamed).length > 0;
        if (isRenaming) onRenamed(productId, finished.renamed);
        let result = null;
        try {
          result = await writeNames(folder, { split, round, answer, finished, isDropped });
        } finally {
          if (isRenaming && result?.state !== 'named') {
            onRenamed(productId, {});
            if (Object.keys(result?.renamed ?? {}).length) onRenamed(productId, result.renamed);
          }
        }
        if (result?.state !== 'dropped') await keep(result.wrote);

        return result;
      };
      try {
        const result = await whenFree(
          folder,
          request,
          () => isStopped,
          () => asWrite(folder, request, writeKept),
        );
        if (result === undefined) return;
        state = result?.state ?? null;
        renamed = result?.renamed ?? {};
        renameUndrawn(folder, renamed);
      } finally {
        if (state === 'named' || Object.keys(renamed).length > 0) turn.open = later;
        wrote.resolve();
      }
      console.info(`Studio v3: names of ${productId} after ${turnMs} ms: ${state}`);
      if (isStopped) return;
      await onWritten();
      if (!isStopped && (later.size || finished.unjoined.length)) {
        end();
        start(folder, { ...request, created: [], picked: { written: [], open: later } });
      }
    };
    turns.set(folder, turn);
    running.add(turn);
    void write()
      .catch((error) => console.error(`Studio v3: names of ${productId}: ${error.message}`))
      .finally(() => {
        end();
        if (!isStopped) draw(folder, request);
      });
  };

  const startStanding = (folder, request) => {
    const { written, open = new Map() } = request.picked;
    let isStopped = false;
    const waiting = { stop: () => (isStopped = true) };
    running.add(waiting);
    void serialized(folder, async () => {
      const live = turns.get(folder);
      await live?.written;
      const left = new Map([...open, ...(live?.open ?? [])]);
      const split = await standingSplitOf(folder, {
        written,
        open: left,
        live: live && !live.written ? live.split : null,
      });
      if (isStopped) return;
      if (!split) return draw(folder, request);
      const current = turns.get(folder);
      const still = current === live ? left : new Map([...left, ...(current?.open ?? [])]);
      const paths = Object.keys(split.plain.files);
      const standing = [...still].filter(([key]) => paths.some((path) => path.startsWith(`${key}/`)));
      current?.stop();
      begin(folder, { split, open: new Map(standing) }, request);
    })
      .catch((error) => console.error(`Studio v3: names of ${request.productId}: ${error.message}`))
      .finally(() => running.delete(waiting));
  };

  const start = (folder, request) => {
    if (request.created?.length)
      undrawn.set(
        folder,
        new Set([...(undrawn.get(folder) ?? []), ...request.created.map((id) => `components/${id}`)]),
      );
    if (!request.picked.split) return startStanding(folder, request);
    const open = turns.get(folder)?.open ?? new Map();
    stopNames(folder);
    begin(folder, { ...request.picked, open }, request);
  };

  /** Asks for what is still without a name: `picked` is empty, so nothing else is asked for. */
  const startLeft = async (folder, request) => {
    if ((await request.isTurnOpen()) || !(await hasUnnamed(folder)) || request.isStale()) return;
    startStanding(folder, { ...request, picked: { written: [] } });
  };

  return {
    start,
    left: startLeft,
    /** `left`, once until `closed`. */
    opened: async (folder, request) => {
      if (opened.has(folder)) return;
      opened.add(folder);
      await startLeft(folder, request);
    },
    closed: () => {
      opened.clear();
      undrawn.clear();
    },
    stop,
    /** Whether names are being written that no state holds yet: they are no step of the person. */
    isWriting: (folder) => writing.has(folder),
    seen: (folder, { pageId, layoutRounds }) => {
      const turn = turns.get(folder);
      if (!turn || turn.round === null || (pageId ?? START_PAGE_ID) !== START_PAGE_ID) return;
      if (layoutRounds?.some(({ number }) => number > turn.round)) stop(folder);
    },
  };
}
