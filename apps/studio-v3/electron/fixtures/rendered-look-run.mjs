import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { renderedLookOf } from '../extract.mjs';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';

const [folder] = process.argv.slice(-1);
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));

for (const [name, value] of gpuSwitchesOf(process.env, process.argv)) app.commandLine.appendSwitch(name, value);
app.on('window-all-closed', () => undefined);

app.whenReady().then(async () => {
  const vite = spawn('node', [viteChild], {
    cwd: workspaceRoot,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const url = await new Promise((resolve) => {
    createInterface({ input: vite.stdout }).on('line', (line) => {
      const local = localUrlOf(stripVTControlCharacters(line));
      if (local) resolve(local);
    });
  });
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url });
  const page = join(folder, 'pages', 'start');
  const files = {
    html: await readFile(join(page, 'page.html'), 'utf8'),
    css: await readFile(join(page, 'page.css'), 'utf8'),
  };
  const look = renderedLookOf({
    renderBitmaps: renderer.renderBitmaps,
    stateOf: () => startStateOf(folder, { pageId: 'start' }),
  });
  let code = 0;
  try {
    const started = performance.now();
    const frames = await look(files, files);
    const ms = Math.round(performance.now() - started);
    const result = frames.map(({ device, same, diff, before }) => ({
      device,
      same,
      pixels: diff?.pixels ?? null,
      box: diff?.box ?? null,
      size: before ? [before.width, before.height] : null,
    }));
    console.log(`RESULT ${JSON.stringify({ ms, frames: result })}`);
  } catch (error) {
    console.log(`RESULT ${JSON.stringify({ error: error.message })}`);
    code = 1;
  } finally {
    renderer.stop();
    vite.stdin.end();
  }
  setTimeout(() => app.exit(code), 500);
});
