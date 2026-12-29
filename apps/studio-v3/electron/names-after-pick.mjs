import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { serialized } from './queue.mjs';
import { START_PAGE_ID } from './page.mjs';
import { namesTurnOf } from './split-names-turn.mjs';
import { finishedSplitOf } from './split-start-page.mjs';
import { KINDS, USE } from './states-prompt.mjs';
import { askableOf, statesTurnOf, statesWriteOf } from './states-turn.mjs';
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
 * A component a person can operate only since later (`operable`) gets those of that kind in the same way; a step through the states keeps that open for `stepped`.
 * `stop` drops both, `seen` too when a picked start page got a newer round. After a turn that brings no names, no id is left
 * from a CSS class and no input ends in a number. `running` holds what a stop of the app has to stop, `tracked` runs a write that such a stop waits for.
 */
export function namesAfterPickOf({ spawnOf, timeoutMs, running, tracked, onRenamed = () => undefined }) {
  const turns = new Map();
  const opened = new Set();
  const writing = new Set();
  /** Per folder the kinds of states nobody was asked for yet, by the key of the component. */
  const undrawn = new Map();
  const drawing = new Map();
  /** The kinds in `undrawn` an agent left without an answer: they wait for the next question that comes anyway, and cause none. */
  const unanswered = new WeakSet();
  const stopNames = (folder) => turns.get(folder)?.stop();
  const staysOnStep = ([, kinds]) => !kinds.includes('content') || unanswered.has(kinds);
  const stop = (folder, { isStep = false } = {}) => {
    const later = isStep ? [...(undrawn.get(folder) ?? [])].filter(staysOnStep) : [];
    undrawn.delete(folder);
    if (later.length) undrawn.set(folder, new Map(later));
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
      const wanted = await whenFree(
        folder,
        request,
        () => isStopped,
        () => {
          // Names asked for meanwhile give the components new keys: their end draws.
          if (isStopped || turns.has(folder)) return null;
          const open = undrawn.get(folder) ?? new Map();
          const { asked: askable, idle } = askableOf(folder, open);
          for (const key of [...open.keys()]) if (!askable.has(key) && !idle.includes(key)) open.delete(key);
          if ([...askable.values()].some((kinds) => !unanswered.has(kinds)))
            asked = statesTurnOf(folder, askable, { spawn: spawnOf() });

          return askable;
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
          for (const [key, kinds] of wanted) {
            if (!settled.includes(key) && existsSync(join(folder, key))) continue;
            // Operable only since the question: its answer did not know that yet.
            const isLater = settled.includes(key) && left?.has(key) && left.get(key) !== kinds;
            const missing = settled.includes(key) ? (answer.missing.get(key) ?? []) : [];
            const open = KINDS.filter((kind) => missing.includes(kind) || (isLater && kind === USE));
            if (!open.length) left?.delete(key);
            else left?.set(key, open);
            if (!isLater) unanswered.add(open);
          }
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
        if (!isStopped && asked) draw(folder, request);
      },
      (error) => {
        end();
        undrawn.delete(folder);
        console.error(`Studio v3: states of ${productId}: ${error.message}`);
      },
    );
  };
  const renameUndrawn = (folder, renamed) => {
    const open = undrawn.get(folder);
    if (!open) return;
    const entries = [...open].map(([key, kinds]) => [renamed[key] ? `components/${renamed[key]}` : key, kinds]);
    undrawn.set(folder, new Map(entries));
  };

  const begin = (folder, { split, round = null, newest = round, open }, request) => {
    const { productId, handed, onWritten, keep = () => undefined } = request;
    const asked = namesTurnOf(split, { spawn: spawnOf(), timeoutMs });
    let isStopped = false;
    const own = askedIn(split);
    const later = new Map([...open].filter(([key]) => !own.has(key)));
    const turn = {
      newest,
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
          result = await writeNames(folder, { split, round, newest, answer, finished, isDropped });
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

  const leaveOpen = (folder, keys, kinds) => {
    const open = undrawn.get(folder) ?? new Map();
    for (const key of keys)
      open.set(
        key,
        open.has(key) ? KINDS.filter((kind) => kinds.includes(kind) || open.get(key).includes(kind)) : kinds,
      );
    undrawn.set(folder, open);
  };

  const start = (folder, request) => {
    if (request.created?.length)
      leaveOpen(
        folder,
        request.created.map((id) => `components/${id}`),
        KINDS,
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
    /** Asks what a person does to the components `keys`, which can be operated only now. */
    operable: (folder, request, keys) => {
      leaveOpen(folder, keys, [USE]);
      draw(folder, request);
    },
    /** Asks for what a step through the states broke off, where it still applies. */
    stepped: draw,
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
      if (!turn || turn.newest === null || (pageId ?? START_PAGE_ID) !== START_PAGE_ID) return;
      if (layoutRounds?.some(({ number }) => number > turn.newest)) stop(folder);
    },
  };
}
