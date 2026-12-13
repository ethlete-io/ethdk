import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { readDesign } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project', import.meta.url));

const mutatorSource = `
const fs = require('node:fs');
const { join } = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { source, copy, mode, stopAt } = workerData;
const file = join(source, 'sketch.json');
const text = fs.readFileSync(file, 'utf8');
parentPort.postMessage('started');
while (Date.now() < stopAt) {
  if (mode === 'remove') {
    fs.cpSync(source, copy, { recursive: true });
    fs.rmSync(copy, { recursive: true, force: true });
  } else {
    fs.writeFileSync(file, '');
    fs.writeFileSync(file, text);
  }
}
parentPort.postMessage('done');
`;

const readsDuring = async (mode: 'remove' | 'rewrite') => {
  const root = mkdtempSync(join(tmpdir(), 'design-read-race-'));

  try {
    cpSync(fixture, root, { recursive: true });
    const sketches = join(root, '.ethlete', 'design', 'tomflix', 'sketches');
    const source = join(sketches, 'foundations-farben');
    const sketchCount = readDesign(root).sketches.length;
    const stopAt = Date.now() + 2000;
    const worker = new Worker(mutatorSource, {
      eval: true,
      workerData: { source, copy: join(sketches, 'foundations-farben-copy'), mode, stopAt },
    });
    await new Promise((started) => worker.once('message', started));
    const finished = new Promise((done) => worker.once('message', done));
    const failures: string[] = [];
    let reads = 0;

    while (Date.now() < stopAt) {
      reads++;
      try {
        const { sketches: read } = readDesign(root);
        assert.ok(read.length >= sketchCount - 1, `a read lost more than the sketch being written: ${read.length}`);
      } catch (error) {
        failures.push(String(error instanceof Error ? error.message : error));
      }
    }

    await finished;
    await worker.terminate();

    return { reads, failures };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('readDesign never throws while a sketch folder is copied in and removed', async () => {
  const { reads, failures } = await readsDuring('remove');

  assert.ok(reads > 0);
  assert.deepEqual(failures.slice(0, 3), [], `${failures.length} of ${reads} reads threw`);
});

test('readDesign never throws while sketch.json is rewritten in place', async () => {
  const { reads, failures } = await readsDuring('rewrite');

  assert.ok(reads > 0);
  assert.deepEqual(failures.slice(0, 3), [], `${failures.length} of ${reads} reads threw`);
});
