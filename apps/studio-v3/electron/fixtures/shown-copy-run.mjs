import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { allowDesignRoot } from '../design-root.mjs';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { designRootOf, startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';
import { syncShown } from '../shown-copy.mjs';

const [project, shown, shotDir] = process.argv.slice(-3);
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));

const PROBE = `(() => {
  const section = document.querySelector('[data-frame-box$=":desktop"] [data-section="kopf"]');
  const style = (selector) => getComputedStyle(section.querySelector(selector));
  const image = section?.querySelector('img');
  return section && {
    gap: getComputedStyle(section).columnGap,
    font: style('h1').fontFamily,
    button: { display: style('button').display, radius: style('button').borderRadius, classes: section.querySelector('button').className },
    rows: [...section.querySelectorAll('li')].map((row) => row.textContent.trim()),
    image: { width: image.naturalWidth, src: decodeURIComponent(image.src) },
  };
})()`;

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
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url });
  const drawn = async (from) => {
    const state = await startStateOf(join(designRootOf(from), 'product-a'), { pageId: 'start' });
    const started = performance.now();
    const { findings } = await renderer.render(state, 1, 'werkbank', { shotDir });
    const ms = Math.round(performance.now() - started);
    const [window] = BrowserWindow.getAllWindows();

    return { ms, findings, look: await window.webContents.executeJavaScript(PROBE) };
  };
  let code = 0;
  try {
    await allowDesignRoot(vite, project, { shown });
    const inProduct = await drawn(project);
    await syncShown(join(designRootOf(project), 'product-a'), join(designRootOf(shown), 'product-a'));
    await rm(join(project, '.ethlete'), { recursive: true });
    console.log(`RESULT ${JSON.stringify({ inProduct, inCopy: await drawn(shown) })}`);
  } catch (error) {
    console.log(`RESULT ${JSON.stringify({ error: error.stack })}`);
    code = 1;
  } finally {
    renderer.stop();
    vite.stdin.end();
  }
  setTimeout(() => app.exit(code), 500);
});
