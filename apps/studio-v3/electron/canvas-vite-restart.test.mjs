import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  brandOf,
  canvasProductOf,
  groupPidsOf,
  launchCanvasApp,
  openCanvas,
  paintedCanvasOf,
  waitFor,
} from './fixtures/canvas-app.mjs';

test(
  'after the Vite child dies, Studio starts it again on the same port and an html edit reaches the canvas',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-vite-restart-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const { project, roundDir } = await canvasProductOf(dir);
    const { app, page } = await launchCanvasApp(t, { dir, project });
    const canvas = await openCanvas(page);
    assert.equal(await brandOf(canvas), 'a0');
    const shellUrl = new URL(page.url());

    const [vitePid] = await waitFor(async () => {
      const pids = await groupPidsOf(app.pid, 'vite-child.mjs');
      return pids.length === 1 ? pids : null;
    }, 'the Vite child');
    process.kill(vitePid, 'SIGKILL');

    const [respawned] = await waitFor(async () => {
      const pids = await groupPidsOf(app.pid, 'vite-child.mjs');
      return pids.length === 1 && pids[0] !== vitePid ? pids : null;
    }, 'a new Vite child');
    assert.notEqual(respawned, vitePid);
    await waitFor(async () => (await fetch(`${shellUrl.origin}/canvas.html`)).ok, 'Vite answers on the same port');

    const htmlFile = join(roundDir, 'variante-a', 'page.component.html');
    await writeFile(htmlFile, (await readFile(htmlFile, 'utf8')).replace('>a0<', '>a1<'));
    await waitFor(
      async () => {
        const frame = await paintedCanvasOf(page);
        return frame && (await brandOf(frame)) === 'a1';
      },
      'the html edit after the restart reaches the canvas',
      60_000,
    );
    assert.equal(new URL(page.url()).origin, shellUrl.origin, 'the shell stays on the same origin');
  },
);
