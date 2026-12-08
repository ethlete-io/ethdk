import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { chooseSubSketchMode, writeFileMaking } from './sketch-actions.mts';

const readerSource = `
const { parentPort, workerData } = require('node:worker_threads');
import(workerData.actions).then(({ readJson }) => {
  const stopAt = Date.now() + workerData.ms;
  let reads = 0;
  let partial = null;
  while (Date.now() < stopAt && !partial) {
    try {
      readJson(workerData.file);
      reads++;
    } catch (error) {
      if (error instanceof SyntaxError) partial = error.message;
    }
  }
  parentPort.postMessage({ reads, partial });
});
`;

const sketchJson = {
  target: 'watchlist-button',
  change: { part: 'film-card', notes: ['n1'] },
  rounds: [{ directions: ['a'] }],
  variantInfo: { a: { round: 1, note: 'nachher a' } },
  status: 'in progress',
};

const resetAtomically = (file: string) => {
  writeFileSync(`${file}.reset`, JSON.stringify(sketchJson, null, 2) + '\n');
  renameSync(`${file}.reset`, file);
};

test('a reader never sees a half-written sketch.json while the server records "So ausarbeiten"', async () => {
  const designRoot = mkdtempSync(join(tmpdir(), 'sketch-write-race-'));
  const sketchDir = join(designRoot, 'tomflix', 'sketches', 'watchlist-button');
  const file = join(sketchDir, 'sketch.json');
  mkdirSync(sketchDir, { recursive: true });
  resetAtomically(file);

  try {
    const ms = 1000;
    const reader = new Worker(readerSource, {
      eval: true,
      workerData: { file, ms, actions: new URL('./sketch-actions.mts', import.meta.url).href },
    });
    const result = new Promise<{ reads: number; partial: string | null }>((done) => reader.once('message', done));
    let writes = 0;
    let finished = false;
    result.then(() => (finished = true));

    while (!finished) {
      resetAtomically(file);
      const chosen = chooseSubSketchMode({
        designRoot,
        product: 'tomflix',
        sketch: 'watchlist-button',
        mode: 'work-out',
        write: writeFileMaking,
      });
      assert.equal(chosen.ok, true);
      writes++;
      await new Promise((tick) => setImmediate(tick));
    }

    const { reads, partial } = await result;
    await reader.terminate();
    assert.equal(partial, null, `after ${writes} server writes and ${reads} whole reads, a reader parsed: ${partial}`);
  } finally {
    rmSync(designRoot, { recursive: true, force: true });
  }
});
