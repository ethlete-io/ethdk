import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, openCanvas } from './fixtures/canvas-app.mjs';

const DATABASE = 'canvas-storage-probe';

test(
  'the canvas starts every run with empty storage, also with the same config folder',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-storage-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const { project } = await canvasProductOf(dir);

    const first = await launchCanvasApp(t, { dir, project });
    const written = await (
      await openCanvas(first.page)
    ).evaluate(
      (name) =>
        new Promise((resolve, reject) => {
          localStorage.setItem(name, 'kept');
          const request = indexedDB.open(name, 1);
          request.onupgradeneeded = () => request.result.createObjectStore('rows');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const transaction = request.result.transaction('rows', 'readwrite');
            transaction.objectStore('rows').put('kept', 'row');
            transaction.oncomplete = async () => {
              request.result.close();
              resolve((await indexedDB.databases()).map((database) => database.name));
            };
            transaction.onerror = () => reject(transaction.error);
          };
        }),
      DATABASE,
    );
    assert.ok(written.includes(DATABASE), 'the first run wrote the probe database');
    await first.stop();

    const second = await launchCanvasApp(t, { dir, project });
    const left = await (
      await openCanvas(second.page)
    ).evaluate(
      async (name) => ({
        databases: (await indexedDB.databases()).map((database) => database.name).filter((entry) => entry === name),
        local: localStorage.getItem(name),
      }),
      DATABASE,
    );
    assert.deepEqual(left, { databases: [], local: null }, 'nothing the canvas stored in the first run is left');
  },
);
