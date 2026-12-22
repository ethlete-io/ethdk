import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { allowDesignRoot } from '../design-root.mjs';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';

const [folder, specFile] = process.argv.slice(-2);
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));
const SETTLE_MS = 1500;

for (const [name, value] of gpuSwitchesOf(process.env, process.argv)) app.commandLine.appendSwitch(name, value);
app.on('window-all-closed', () => undefined);

app.whenReady().then(async () => {
  const vite = spawn('node', [viteChild], { cwd: workspaceRoot, stdio: ['pipe', 'pipe', 'inherit', 'ipc'] });
  const url = await new Promise((resolve) => {
    createInterface({ input: vite.stdout }).on('line', (line) => {
      const local = localUrlOf(stripVTControlCharacters(line));
      if (local) resolve(local);
    });
  });
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url, timeoutMs: 90_000 });
  let code = 0;
  try {
    await allowDesignRoot(vite, resolvePath(folder, '../../..'));
    const results = [];
    for (const { files, render } of JSON.parse(await readFile(specFile, 'utf8'))) {
      for (const [path, content] of Object.entries(files)) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), content);
      }
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      const state = await startStateOf(folder, { pageId: 'start' });
      const { findings } = await renderer.render(state, 1, render);
      results.push(findings.filter(({ kind }) => kind === 'not-drawn').map(({ text }) => text));
    }
    console.log(`RESULT ${JSON.stringify(results)}`);
  } catch (error) {
    console.log(`RESULT ${JSON.stringify({ error: error.message })}`);
    code = 1;
  } finally {
    renderer.stop();
    vite.stdin.end();
  }
  setTimeout(() => app.exit(code), 500);
});
