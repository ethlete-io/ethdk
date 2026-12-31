import { allowDesignRoot } from './design-root.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  net,
  Notification,
  protocol,
  session,
  webContents,
} from 'electron';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { constants } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import {
  blockCanvasEgress,
  canvasRootsOf,
  handleCanvasProtocol,
  navigationAllowed,
  registerCanvasScheme,
  SHELL_ENTRY_ARGUMENT,
  startCanvasHmr,
} from './canvas-protocol.mjs';
import { browserStatesOf } from './browser-states.mjs';
import { canvasWorkOf } from './canvas-work.mjs';
import { canvasLoadsEnded } from './canvas-loads.mjs';
import { PROTOTYPE_WINDOW_ARGUMENT, prototypeWindowOf } from './prototype-window.mjs';
import { faultBagIn } from './fault-bag-window.mjs';
import { gpuSwitchesOf } from './gpu-switches.mjs';
import { withinCloseLimit } from './queue.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { roundRenderOf } from './round-render.mjs';
import { setLoadsEnded } from './start-page-replace.mjs';
import { workNoticesOf } from './work-notice.mjs';
import { videoStillsOf } from './video-stills.mjs';
import { logoPixelsOf } from './own-logo-pixels.mjs';
import { isPortTaken, localUrlOf, portLineOf, readPort, studioUrl, waitUntilReady } from './server-ready.mjs';

if (
  process.env.STUDIO_V3_HEADLESS === '1' &&
  (process.env.WAYLAND_DISPLAY || !process.argv.includes('--ozone-platform=x11'))
) {
  console.error(
    'Studio v3: STUDIO_V3_HEADLESS=1 needs WAYLAND_DISPLAY unset and --ozone-platform=x11, or the window opens on the real screen. Start it with `nx run studio-v3:electron-headless`.',
  );
  process.exit(1);
}

for (const [name, value] of gpuSwitchesOf(process.env, process.argv)) app.commandLine.appendSwitch(name, value);
// CSP and the webRequest block do not see a canvas `<link rel=dns-prefetch>`, which would still send a DNS query for
// any host. Studio's own pages are all on 127.0.0.1.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost');
registerCanvasScheme(protocol);
setLoadsEnded(() => canvasLoadsEnded(webContents.getAllWebContents()));

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const viteChildPath = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));
const preloadPath = fileURLToPath(new URL('./preload.cjs', import.meta.url));
const stopping = new AbortController();
let vite;
const designRootOf = (project) => join(resolve(project), '.ethlete', 'design');
const shownOf = (path) => shownProjectOf(app.getPath('userData'), path);
let project = process.env.STUDIO_V3_PROJECT ? resolve(process.env.STUDIO_V3_PROJECT) : null;
let viteExited;
let viteUrl;
const viteRestarts = [];
const VITE_RESTART_LIMIT = 3;
const VITE_RESTART_WINDOW_MS = 60_000;
const CANVAS_STORAGES = ['cachestorage', 'filesystem', 'indexdb', 'localstorage', 'serviceworkers', 'websql'];
let stopAgents = async () => undefined;

async function stopVite() {
  if (!vite) return;
  const deadline = setTimeout(() => vite.kill('SIGKILL'), 5000).unref();
  try {
    vite.stdin.end();
    await viteExited;
  } finally {
    clearTimeout(deadline);
  }
}

function exit(code) {
  if (stopping.signal.aborted) return;
  stopping.abort();
  void Promise.all([withinCloseLimit(stopAgents()), stopVite()]).then(
    () => app.exit(code),
    (error) => {
      console.error(`Studio v3: ${error.message}`);
      app.exit(code || 1);
    },
  );
}

function fail(error) {
  if (stopping.signal.aborted) return;
  console.error(`Studio v3: ${error.message}`);
  exit(1);
}

function startVite(env = process.env) {
  const child = spawn('node', [viteChildPath], {
    cwd: workspaceRoot,
    env,
    stdio: ['pipe', 'pipe', 'inherit', 'ipc'],
  });
  vite = child;
  viteExited = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      resolve();
      onViteExit(code ?? 128 + constants.signals[signal]);
    });
    child.once('error', (error) => {
      resolve();
      fail(error);
    });
  });
  child.stdin.on('error', fail);
  child.stdout.pipe(process.stdout, { end: false });
  return child;
}

function onViteExit(code) {
  if (stopping.signal.aborted) return;
  const now = Date.now();
  while (viteRestarts.length && now - viteRestarts[0] > VITE_RESTART_WINDOW_MS) viteRestarts.shift();
  if (!viteUrl || viteRestarts.length >= VITE_RESTART_LIMIT) {
    exit(code);
    return;
  }
  viteRestarts.push(now);
  console.error(`Studio v3: Vite exited with ${code}, starting it again on ${viteUrl}`);
  void restartVite(viteUrl).catch(fail);
}

// The canvas cannot run Vite's reconnect ping (its CSP blocks the ping's blob worker). The shell's own Vite client
// pings the same port, reloads the shell, and so reloads the canvas: the port and the canvas HMR relay must not change.
async function restartVite(url) {
  const child = startVite({ ...process.env, STUDIO_V3_RESTART_PORT: new URL(url).port });
  const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(60_000)]);
  if (!(await waitForViteListen({ child, url, signal }))) return;
  await waitUntilReady(url, { signal });
  if (project && child.connected) await allowDesignRoot(child, project, { shown: shownOf(project) });
}

async function waitForViteListen({ child, url, signal }) {
  const output = createInterface({ input: child.stdout });
  const closeOutput = () => output.close();
  signal.addEventListener('abort', closeOutput, { once: true });

  try {
    // Vite prints its local URL after it binds the port. An HTTP response alone could come from a competing process.
    for await (const line of output) {
      const localUrl = localUrlOf(stripVTControlCharacters(line));
      if (localUrl && (url === undefined || localUrl === url)) return localUrl;
    }
    signal.throwIfAborted();
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit', { signal });
  } finally {
    signal.removeEventListener('abort', closeOutput);
    output.close();
  }
}

async function openWindow(url) {
  const prototypeName = randomUUID();
  const studioWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath,
      additionalArguments: [`${SHELL_ENTRY_ARGUMENT}${url}`, `${PROTOTYPE_WINDOW_ARGUMENT}${prototypeName}`],
    },
  });

  studioWindow.webContents.setAudioMuted(true);
  const canvasOf = (contents) => ({
    work: canvasWorkOf(contents, { metricsOf: () => app.getAppMetrics() }),
    browserStates: browserStatesOf(contents),
  });
  const studioCanvas = canvasOf(studioWindow.webContents);
  const prototypeWindow = prototypeWindowOf({ window: studioWindow, name: prototypeName, canvasOf });
  ipcMain.handle('canvas:work', (_event, place) =>
    place === 'prototype-window' ? (prototypeWindow.canvas()?.work() ?? null) : studioCanvas.work(),
  );
  const showStudio = () => {
    if (studioWindow.isDestroyed()) return;
    if (studioWindow.isMinimized()) studioWindow.restore();
    studioWindow.show();
    studioWindow.focus();
  };
  ipcMain.handle('window:show', showStudio);
  ipcMain.handle('canvas:browser-states', () =>
    Promise.all([studioCanvas.browserStates(), prototypeWindow.canvas()?.browserStates()]).then(() => undefined),
  );
  const roundRender = roundRenderOf({ BrowserWindow, nativeImage, url });
  const faults = faultBagIn({
    app,
    ipcMain,
    window: studioWindow,
    showStudio,
    projectOf: () => project,
    appRoot: workspaceRoot,
  });
  const stopStudio = registerStudioIpc({
    onStep: faults.onStep,
    ipcMain,
    dialog,
    app,
    window: studioWindow,
    layoutFanOut: { renderCheck: roundRender.render, openRender: roundRender.open },
    renderBitmaps: roundRender.renderBitmaps,
    renderSdkPart: roundRender.renderSdkPart,
    isRenderBusy: roundRender.isBusy,
    stillsOf: videoStillsOf({ BrowserWindow }),
    logoPixels: logoPixelsOf({ BrowserWindow }),
    savePng: roundRender.savePng,
    notify: workNoticesOf({
      Notification: process.env.STUDIO_V3_HEADLESS === '1' ? null : Notification,
      isFocused: () => BrowserWindow.getFocusedWindow() !== null,
      show: showStudio,
    }),
    onProject: (root) => {
      project = root;
      if (!vite?.connected) return undefined;

      return allowDesignRoot(vite, root, { shown: shownOf(root) });
    },
  });
  stopAgents = () => {
    roundRender.stop();

    return Promise.all([stopStudio(), faults.settled()]);
  };
  // The hidden render window would keep the app alive after the last visible window closes ('window-all-closed').
  studioWindow.once('closed', () => roundRender.stop());

  const guardNavigation = (event) => {
    const byShell = event.initiator === null || event.initiator?.parent === null;
    if (!navigationAllowed({ url: event.url, isMainFrame: event.isMainFrame, byShell }, url)) event.preventDefault();
  };
  studioWindow.webContents.on('will-frame-navigate', guardNavigation);
  studioWindow.webContents.on('will-redirect', guardNavigation);
  await studioWindow.loadURL(url).catch((error) => {
    // Electron rejects the first load when the window reloads before it has ended: the reload then loads the page.
    if (error.code !== 'ERR_ABORTED') throw error;
  });
}

app.on('before-quit', (event) => {
  event.preventDefault();
  exit(0);
});
app.on('window-all-closed', () => exit(0));
process.on('SIGINT', () => exit(130));
process.on('SIGTERM', () => exit(143));

async function start() {
  const port = readPort(process.env);
  if (port !== 0 && (await isPortTaken(port))) throw new Error(`Port ${port} is already in use`);
  await app.whenReady();
  stopping.signal.throwIfAborted();

  const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(60_000)]);
  let url;
  try {
    url = await waitForViteListen({ child: startVite(), url: port === 0 ? undefined : studioUrl(port), signal });
    console.log(portLineOf(new URL(url).port));
    await waitUntilReady(url, { signal });
  } catch (error) {
    if (signal.reason?.name === 'TimeoutError') {
      throw new Error(`Timed out waiting for Studio Vite on port ${port}`, { cause: error });
    }
    throw error;
  }
  stopping.signal.throwIfAborted();
  viteUrl = url;
  const hmr = await startCanvasHmr({ vitePort: new URL(url).port });
  handleCanvasProtocol({
    protocol,
    net,
    port: new URL(url).port,
    hmr,
    shellOrigin: new URL(url).origin,
    appRoot: fileURLToPath(new URL('..', import.meta.url)),
    roots: () =>
      canvasRootsOf(workspaceRoot, ...(project ? [designRootOf(project), designRootOf(shownOf(project))] : [])),
  });
  blockCanvasEgress({ session: session.defaultSession, hmr });
  // The canvas stores as a third-party frame of the shell. Clearing by CANVAS_ORIGIN (clearStorageData and clearData
  // with 'origin-in-all-contexts', Electron 45) leaves that partition, so this clears the session, which only the
  // shell and the canvas use.
  await session.defaultSession.clearStorageData({ storages: CANVAS_STORAGES });
  await openWindow(url);
}

void start().catch(fail);
