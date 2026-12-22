import { app, BrowserWindow, nativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { gpuSwitchesOf } from '../gpu-switches.mjs';
import { allowDesignRoot } from '../design-root.mjs';
import { startStateOf } from '../product-state.mjs';
import { roundRenderOf } from '../round-render.mjs';
import { localUrlOf } from '../server-ready.mjs';

const [source, project, shotDir] = process.argv.slice(-3);
const folder = join(project, '.ethlete', 'design', 'product-a');
const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const viteChild = fileURLToPath(new URL('../vite-child.mjs', import.meta.url));
const round = join(folder, 'pages', 'start', 'layouts-round-1');

const padding = 31;
const pageOf = (
  gap,
  title,
) => `<section data-section="kopf" class="grid grid-cols-[2fr_1fr] gap-[${gap}px] p-[${padding}px]">
  <h1 class="text-[47px] font-heading">${title}</h1>
  <p class="rounded-[13px] bg-[rgb(12,34,56)] p-6 text-white">Montag bis Freitag, 8 bis 17 Uhr</p>
</section>
<section data-section="leistungen" class="flex flex-wrap gap-6 p-[${padding}px]">
  <p class="w-[210px] border p-4">Fahrräder</p>
  <p class="w-[210px] border p-4">Reparatur</p>
  <p class="w-[210px] border p-4">Verleih</p>
</section>
`;

const probe = `(() => {
  const grid = document.querySelector('[data-frame-box$=":desktop"] [data-section="kopf"]');
  const style = grid && getComputedStyle(grid);
  return style && { display: style.display, gap: style.columnGap, padding: style.paddingLeft };
})()`;

const sheetProbeOf = (gap) => `(() => {
  const sheet = [...document.querySelectorAll('style[data-vite-dev-id*="design-tailwind"]')].map((style) => style.textContent).join('');
  const host = document.body.appendChild(document.createElement('div'));
  host.setAttribute('data-design-host', '');
  const element = host.appendChild(document.createElement('div'));
  element.className = 'grid gap-[${gap}px]';
  const style = getComputedStyle(element);
  const look = { rules: sheet.includes('.gap-\\\\[${gap}px\\\\]'), gap: style.columnGap };
  host.remove();
  return look;
})()`;

const settledLookOf = async (window, gap) => {
  const deadline = performance.now() + 5000;
  let look = await window.webContents.executeJavaScript(sheetProbeOf(gap));
  while (!look.rules && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    look = await window.webContents.executeJavaScript(sheetProbeOf(gap));
  }
  return look;
};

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
  const canvas = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await canvas.loadURL(new URL('canvas.html', url).href);
  const renderer = roundRenderOf({ BrowserWindow, nativeImage, url });
  const checks = [];
  const check = async (id, gap) => {
    const state = await startStateOf(folder, { pageId: 'start' });
    const started = performance.now();
    const { findings, shots } = await renderer.render(state, 1, id, { shotDir });
    const ms = Math.round(performance.now() - started);
    const window = BrowserWindow.getAllWindows().find((other) => other !== canvas);
    checks.push({
      id,
      ms,
      look: await window.webContents.executeJavaScript(probe),
      sheet: await window.webContents.executeJavaScript(sheetProbeOf(gap)),
      canvas: await settledLookOf(canvas, gap),
      findings,
      shots,
    });
  };
  const draw = async (id, gap) => {
    await mkdir(round, { recursive: true });
    await writeFile(join(round, `${id}.html`), pageOf(gap, `Werkstatt ${id}`));
    await writeFile(join(round, `${id}.css`), '');
    await writeFile(
      join(round, `${id}.json`),
      JSON.stringify({ name: id, why: 'Kurz und klar.', recommended: id === 'werkbank' }),
    );
  };
  let code = 0;
  try {
    await allowDesignRoot(vite, project);
    await cp(source, project, { recursive: true });
    await draw('werkbank', 37);
    await check('werkbank', 37);
    await draw('schaufenster', 41);
    await check('schaufenster', 41);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await check('schaufenster', 41);
    await rm(join(project, '.ethlete'), { recursive: true });
    await new Promise((resolve) => setTimeout(resolve, 500));
    await cp(source, project, { recursive: true });
    await draw('hinterhof', 43);
    await check('hinterhof', 43);
    console.log(`RESULT ${JSON.stringify({ checks })}`);
  } catch (error) {
    console.log(`RESULT ${JSON.stringify({ error: error.message })}`);
    code = 1;
  } finally {
    renderer.stop();
    vite.stdin.end();
  }
  setTimeout(() => app.exit(code), 500);
});
