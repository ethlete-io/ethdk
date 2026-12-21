import { allowDesignRoot } from './design-root.mjs';
import { app, BrowserWindow, dialog, ipcMain, nativeImage, net, protocol, session } from 'electron';
import { spawn } from 'node:child_process';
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
import { gpuSwitchesOf } from './gpu-switches.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { roundRenderOf } from './round-render.mjs';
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
registerCanvasScheme(protocol);

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const viteChildPath = fileURLToPath(new URL('./vite-child.mjs', import.meta.url));
const preloadPath = fileURLToPath(new URL('./preload.cjs', import.meta.url));
const stopping = new AbortController();
let vite;
const designRootOf = (project) => join(resolve(project), '.ethlete', 'design');
let designRoot = process.env.STUDIO_V3_PROJECT ? designRootOf(process.env.STUDIO_V3_PROJECT) : null;
let viteExited;
let stopAgents = () => undefined;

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
  stopAgents();
  void stopVite().then(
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

function startVite() {
  vite = spawn('node', [viteChildPath], {
    cwd: workspaceRoot,
    stdio: ['pipe', 'pipe', 'inherit', 'ipc'],
  });
  viteExited = new Promise((resolve) => {
    vite.once('exit', (code, signal) => {
      resolve();
      exit(code ?? 128 + constants.signals[signal]);
    });
    vite.once('error', (error) => {
      resolve();
      fail(error);
    });
  });
  vite.stdin.on('error', fail);
  vite.stdout.pipe(process.stdout, { end: false });
  return vite.stdout;
}

async function waitForViteListen({ stdout, url, signal }) {
  const output = createInterface({ input: stdout });
  const closeOutput = () => output.close();
  signal.addEventListener('abort', closeOutput, { once: true });

  try {
    // Vite prints its local URL after it binds the port. An HTTP response alone could come from a competing process.
    for await (const line of output) {
      const localUrl = localUrlOf(stripVTControlCharacters(line));
      if (localUrl && (url === undefined || localUrl === url)) return localUrl;
    }
    signal.throwIfAborted();
    await once(vite, 'exit', { signal });
  } finally {
    signal.removeEventListener('abort', closeOutput);
    output.close();
  }
}

async function openWindow(url) {
  const studioWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath,
      additionalArguments: [`${SHELL_ENTRY_ARGUMENT}${url}`],
    },
  });

  const roundRender = roundRenderOf({ BrowserWindow, nativeImage, url });
  const stopStudio = registerStudioIpc({
    ipcMain,
    dialog,
    app,
    window: studioWindow,
    layoutFanOut: { renderCheck: roundRender.render },
    renderBitmaps: roundRender.renderBitmaps,
    onProject: (root) => {
      designRoot = designRootOf(root);
      if (!vite?.connected) return undefined;

      return allowDesignRoot(vite, root);
    },
  });
  stopAgents = () => {
    roundRender.stop();
    stopStudio();
  };
  // The hidden render window would keep the app alive after the last visible window closes ('window-all-closed').
  studioWindow.once('closed', () => roundRender.stop());

  const guardNavigation = (event) => {
    const byShell = event.initiator === null || event.initiator?.parent === null;
    if (!navigationAllowed({ url: event.url, isMainFrame: event.isMainFrame, byShell }, url)) event.preventDefault();
  };
  studioWindow.webContents.on('will-frame-navigate', guardNavigation);
  studioWindow.webContents.on('will-redirect', guardNavigation);
  studioWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await studioWindow.loadURL(url);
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
    url = await waitForViteListen({ stdout: startVite(), url: port === 0 ? undefined : studioUrl(port), signal });
    console.log(portLineOf(new URL(url).port));
    await waitUntilReady(url, { signal });
  } catch (error) {
    if (signal.reason?.name === 'TimeoutError') {
      throw new Error(`Timed out waiting for Studio Vite on port ${port}`, { cause: error });
    }
    throw error;
  }
  stopping.signal.throwIfAborted();
  const hmr = await startCanvasHmr({ vitePort: new URL(url).port });
  handleCanvasProtocol({
    protocol,
    net,
    port: new URL(url).port,
    hmr,
    shellOrigin: new URL(url).origin,
    appRoot: fileURLToPath(new URL('..', import.meta.url)),
    roots: () => canvasRootsOf(workspaceRoot, designRoot),
  });
  blockCanvasEgress({ session: session.defaultSession, hmr });
  await openWindow(url);
}

void start().catch(fail);
