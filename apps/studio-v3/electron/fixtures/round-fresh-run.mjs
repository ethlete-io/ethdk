import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { allowDesignRoot } from '../design-root.mjs';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';

const [folder, shotDir, specFile] = process.argv.slice(-3);
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));

for (const [name, value] of gpuSwitchesOf(process.env, process.argv)) app.commandLine.appendSwitch(name, value);
app.on('window-all-closed', () => undefined);

const round = join(folder, 'pages', 'start', 'layouts-round-1');
const shadeOf = (version) => (version + 1) * 10;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Two bands that name the version in their colour: the first is set by the markup alone, the second by the stylesheet alone. */
const htmlOf = (version) =>
  `<main data-section="inhalt"><div style="height: 100px; background: rgb(${shadeOf(version)} 0 0)">Stand ${version}</div><div class="band">Stil</div><p class="stand-${version}">Text ${version}</p></main>`;
const cssOf = (version) =>
  `.band { height: 100px; background: rgb(0 ${shadeOf(version)} 0); } .stand-${version} { font-size: ${20 + (version % 9)}px; }`;

const versionOf = (value) => Math.round(value / 10) - 1;

const seenIn = async (path) => {
  const image = nativeImage.createFromPath(path);
  const { width } = image.getSize();
  const bitmap = image.toBitmap();
  const at = (y) => (y * width + width - 20) * 4;

  return { html: versionOf(bitmap[at(50) + 2]), css: versionOf(bitmap[at(150) + 1]) };
};

app.whenReady().then(async () => {
  const vite = spawn('node', [viteChild], { cwd: workspaceRoot, stdio: ['pipe', 'pipe', 'inherit', 'ipc'] });
  const url = await new Promise((resolve) => {
    createInterface({ input: vite.stdout }).on('line', (line) => {
      const local = localUrlOf(stripVTControlCharacters(line));
      if (local) resolve(local);
    });
  });
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url, timeoutMs: 90_000 });
  const { looks, ids } = JSON.parse(await readFile(specFile, 'utf8'));
  let code = 0;
  try {
    await allowDesignRoot(vite, resolvePath(folder, '../../..'));
    await mkdir(round, { recursive: true });
    for (const id of ids) {
      await writeFile(join(round, `${id}.html`), htmlOf(0));
      await writeFile(join(round, `${id}.css`), cssOf(0));
      await writeFile(join(round, `${id}.json`), JSON.stringify({ name: id, why: id, recommended: id === ids[0] }));
    }
    for (const id of ids) await renderer.render(await startStateOf(folder, { pageId: 'start' }), 1, id, { shotDir });
    const results = [];
    for (const [index, { order, gap = 0, wait = 0 }] of looks.entries()) {
      const version = index + 1;
      const id = ids[index % ids.length];
      for (const [at, ext] of order.entries()) {
        if (at) await delay(gap);
        await writeFile(join(round, `${id}.${ext}`), ext === 'html' ? htmlOf(version) : cssOf(version));
      }
      await delay(wait);
      const state = await startStateOf(folder, { pageId: 'start' });
      const started = performance.now();
      const { shots } = await renderer.render(state, 1, id, { shotDir });
      const ms = Math.round(performance.now() - started);
      const seen = await Promise.all(shots.map(({ path }) => seenIn(path)));
      results.push({ version, id, order: order.join('+'), gap, wait, ms, seen });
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
