import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { inMain } from './fixtures/in-main.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const inspectPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

/** The URL of every web contents of the app, without the hidden offscreen window Studio itself renders drawings in: a window the canvas opens is never offscreen. */
const openedUrls = async () =>
  JSON.parse(
    await inMain(
      inspectPort,
      `(() => {
        const { BrowserWindow, webContents } = require('electron');
        const isRenderWindow = (one) => one.isOffscreen() && BrowserWindow.fromWebContents(one)?.isVisible() === false;
        return JSON.stringify(webContents.getAllWebContents().filter((one) => !isRenderWindow(one)).map((one) => one.getURL()));
      })()`,
    ),
  );

const settle = () => new Promise((resolve) => setTimeout(resolve, 2_000));

const productOf = async (dir) => {
  const project = join(dir, 'project');
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete', 'design');
  const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  await rename(join(design, name), join(design, 'produkt-a'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { 'produkt-a': entry } }, null, 2));
  await writeFile(join(design, 'produkt-a', 'product.json'), JSON.stringify({ name: 'Produkt A' }));

  return project;
};

const externalOpenerIn = async (dir) => {
  const bin = join(dir, 'bin');
  const log = join(dir, 'opened.log');
  await mkdir(bin);
  await writeFile(log, '');
  const opener = join(bin, 'xdg-open');
  await writeFile(opener, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`);
  await chmod(opener, 0o755);
  const editorLog = join(dir, 'editor.log');
  await writeFile(editorLog, '');
  const editor = join(bin, 'editor');
  await writeFile(editor, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${editorLog}'\n`);
  await chmod(editor, 0o755);

  return { bin, log, editor, editorLog };
};

const outsideLinkIn = async (dir, project) => {
  const outside = join(dir, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'secret.txt'), 'outside the product');
  const link = join(project, '.ethlete', 'design', 'produkt-a', 'linked');
  await symlink(outside, link);

  return `${link}/secret.txt`;
};

const egressServer = async (t) => {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url} cookie=${request.headers.cookie ?? ''}`);
    response.end('reached');
  });
  server.on('upgrade', (request, socket) => {
    requests.push(`UPGRADE ${request.url} cookie=${request.headers.cookie ?? ''}`);
    socket.destroy();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  return { origin: `http://127.0.0.1:${server.address().port}`, requests };
};

test(
  'the canvas cannot take over the shell window, leave its origin, reach other dev server paths, or open anything outside Studio',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-isolation-'));
    const project = await productOf(dir);
    const opener = await externalOpenerIn(dir);
    const linkedOutside = await outsideLinkIn(dir, project);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`, `--inspect=${inspectPort}`], {
      env: {
        ...process.env,
        PATH: `${opener.bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        LAUNCH_EDITOR: opener.editor,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    const entry = page.url();
    const shellOrigin = new URL(entry).origin;
    const mainFrameNavigations = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) mainFrameNavigations.push(frame.url());
    });

    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    const canvas = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().startsWith('studio-canvas://canvas/'));
      if (!frame) return null;

      return (await frame.locator('et-canvas-frames').count()) === 1 ? frame : null;
    }, 'the canvas booted');

    const refusedStatuses = await canvas.evaluate(
      (paths) =>
        Promise.all(
          paths.map((path) =>
            fetch(path).then(
              ({ status }) => [path, status],
              () => [path, 'failed'],
            ),
          ),
        ),
      [
        `/__open-in-editor?file=${encodeURIComponent(join(project, '.ethlete', 'design', 'config.json'))}`,
        `/@fs${linkedOutside}`,
        '/vite.config.mts',
        '/index.html',
        '/src/app/studio-shell.component.ts',
        `/@fs${join(workspaceRoot, 'package.json')}`,
      ],
    );
    await settle();
    assert.equal(await readFile(opener.editorLog, 'utf8'), '', 'the canvas launches no editor');
    assert.deepEqual(
      refusedStatuses.filter(([, status]) => status !== 404),
      [],
      'the canvas reaches no dev server path outside its own',
    );

    const egress = await egressServer(t);
    await page.evaluate(() => {
      localStorage.setItem('studio-shell-secret', 'shell-storage');
      document.cookie = 'studio-shell-secret=shell-cookie; path=/';
    });
    const canvasSees = await canvas.evaluate(
      async ({ target, editorUrl }) => {
        const attempt = (start) => {
          try {
            return start();
          } catch (error) {
            return error;
          }
        };
        fetch(`${target}/fetch`, { mode: 'no-cors', credentials: 'include' }).catch(() => undefined);
        attempt(() => new WebSocket(`${target.replace('http', 'ws')}/socket`));
        const image = new Image();
        image.src = `${target}/image.png`;
        document.body.append(image);
        const styled = document.createElement('div');
        styled.style.cssText = `width: 4px; height: 4px; background-image: url("${target}/style.png")`;
        document.body.append(styled);
        const editorProbe = new Image();
        editorProbe.src = editorUrl;
        attempt(() => navigator.sendBeacon(`${target}/beacon`, 'x'));
        const sandboxed = document.createElement('iframe');
        sandboxed.setAttribute('sandbox', 'allow-scripts');
        sandboxed.srcdoc = `<script>fetch('${target}/sandboxed', { mode: 'no-cors' }).catch(() => {});</script>`;
        document.body.append(sandboxed);
        attempt(
          () =>
            new Worker(
              URL.createObjectURL(new Blob([`fetch('${target}/worker', { mode: 'no-cors' }).catch(() => {});`])),
            ),
        );

        return { storage: localStorage.getItem('studio-shell-secret'), cookie: document.cookie };
      },
      {
        target: egress.origin,
        editorUrl: `${shellOrigin}/__open-in-editor?file=${encodeURIComponent(join(project, '.ethlete', 'design', 'config.json'))}`,
      },
    );
    await settle();
    assert.deepEqual(
      {
        requests: egress.requests,
        editor: await readFile(opener.editorLog, 'utf8'),
        storage: canvasSees.storage,
        cookie: canvasSees.cookie,
      },
      { requests: [], editor: '', storage: null, cookie: '' },
      'the canvas reaches no other host and not the shell dev server, and sees no shell storage or cookie',
    );
    const shellToken = await page.evaluate(
      async () => /const wsToken = "([^"]*)";/u.exec(await (await fetch('/@vite/client')).text())?.[1],
    );
    assert.ok(shellToken, 'the shell Vite client has a socket token');
    const canvasSocket = await canvas.evaluate(
      async (socketUrl) => {
        const opened = await new Promise((resolve) => {
          try {
            const socket = new WebSocket(socketUrl, 'vite-hmr');
            socket.onopen = () => {
              socket.close();
              resolve(true);
            };
            socket.onerror = () => resolve(false);
          } catch {
            resolve(false);
          }
          setTimeout(() => resolve(false), 3_000);
        });

        return { opened, client: await (await fetch('/@vite/client')).text() };
      },
      `ws://127.0.0.1:${new URL(entry).port}/?token=${shellToken}`,
    );
    assert.equal(canvasSocket.opened, false, 'the canvas cannot open the shell Vite socket, also not with its token');
    assert.ok(!canvasSocket.client.includes(shellToken), 'the canvas Vite client does not carry the shell token');
    assert.equal(
      await page.evaluate(() => localStorage.getItem('studio-shell-secret')),
      'shell-storage',
      'the shell keeps its own storage',
    );

    for (const target of [`${shellOrigin}/canvas.html`, entry]) {
      await canvas.evaluate((destination) => {
        window.top.location.href = destination;
      }, target);
      await settle();
      assert.deepEqual(mainFrameNavigations, [], `the canvas cannot navigate the shell window to ${target}`);
      assert.deepEqual(await openedUrls(), [entry]);
    }
    assert.equal(await page.evaluate(() => typeof window.studioV3), 'object');

    const strayFrames = () =>
      page
        .frames()
        .filter((frame) => frame !== page.mainFrame())
        .map((frame) => frame.url())
        .filter(
          (url) =>
            !['', 'about:blank', 'about:srcdoc', 'chrome-error://chromewebdata/'].includes(url) &&
            !url.startsWith('studio-canvas://canvas/'),
        );
    await canvas.evaluate(
      (destinations) => {
        for (const destination of destinations) {
          const nested = document.createElement('iframe');
          nested.src = destination;
          document.body.append(nested);
        }
      },
      [`${shellOrigin}/canvas.html`, 'https://example.invalid/'],
    );
    await settle();
    assert.deepEqual(strayFrames(), [], 'a frame inside the canvas stays on the canvas origin');
    await canvas.evaluate((destination) => {
      location.href = destination;
    }, `${shellOrigin}/canvas.html`);
    await settle();
    assert.deepEqual(strayFrames(), [], 'the canvas frame stays on the canvas origin');
    assert.match(canvas.url(), /^studio-canvas:\/\/canvas\//u);

    await canvas.evaluate(() => {
      window.open('https://example.invalid/popup');
      window.top.location.href = 'mailto:someone@example.invalid';
    });
    await settle();
    assert.equal(await readFile(opener.log, 'utf8'), '', 'a denied popup or navigation opens nothing outside Studio');
    assert.deepEqual(await openedUrls(), [entry]);
  },
);
