import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasProductOf, launchCanvasApp, openCanvas } from './fixtures/canvas-app.mjs';

test('a window that reloads before its first load has ended stays open and loads', { timeout: 240_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-first-load-reload-'));
  const { project } = await canvasProductOf(dir);
  const { app, page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));

  assert.notEqual(await page.evaluate(() => document.readyState), 'complete', 'the first load still runs');
  await page.reload({ waitUntil: 'commit' });

  await openCanvas(page);
  await page.reload({ waitUntil: 'commit' });
  assert.equal(app.exitCode, null, 'Studio still runs');
});
