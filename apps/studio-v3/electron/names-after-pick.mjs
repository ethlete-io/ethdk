import { setTimeout as delay } from 'node:timers/promises';
import { START_PAGE_ID } from './page.mjs';
import { namesTurnOf } from './split-names-turn.mjs';
import { finishedSplitOf } from './split-start-page.mjs';
import { writeNames } from './split-names-write.mjs';

const POLL_MS = 200;

/**
 * The better names of a picked start page, one turn per product folder beside every chat: `start` asks for them and
 * writes them once `handed` settled and `isTurnOpen()` is false, then calls `onWritten`. `stop` drops them, `seen` too
 * when the page got a newer round. After a turn that brings no names, no id is left from a CSS class either. `running` holds what a stop of the app
 * has to stop, `tracked` runs a write that such a stop waits for.
 */
export function namesAfterPickOf({ spawnOf, running, tracked, onRenamed = () => undefined }) {
  const turns = new Map();
  const stop = (folder) => turns.get(folder)?.stop();

  const start = (folder, { productId, picked, handed, isTurnOpen, onWritten }) => {
    stop(folder);
    const asked = namesTurnOf(picked.split, { spawn: spawnOf() });
    let isStopped = false;
    const turn = {
      round: picked.round,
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
      const finished = asking.finished ?? finishedSplitOf(picked.split, answer);
      await handed;
      while (!isStopped && (await isTurnOpen())) await delay(POLL_MS);
      if (isStopped) return;
      let state = null;
      const isRenaming = Object.keys(finished.renamed).length > 0;
      if (isRenaming) onRenamed(productId, finished.renamed);
      try {
        state = (await tracked(() => writeNames(folder, { ...picked, answer, finished })))?.state ?? null;
      } finally {
        if (isRenaming && state !== 'named' && !isStopped) onRenamed(productId, {});
      }
      console.info(`Studio v3: names of ${productId} after ${turnMs} ms: ${state}`);
      if (!isStopped) await onWritten();
    };
    turns.set(folder, turn);
    running.add(turn);
    void write()
      .catch((error) => console.error(`Studio v3: names of ${productId}: ${error.message}`))
      .finally(end);
  };

  return {
    start,
    stop,
    seen: (folder, { pageId, layoutRounds }) => {
      const turn = turns.get(folder);
      if (!turn || (pageId ?? START_PAGE_ID) !== START_PAGE_ID) return;
      if (layoutRounds?.some(({ number }) => number > turn.round)) turn.stop();
    },
  };
}
