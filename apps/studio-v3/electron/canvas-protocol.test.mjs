import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  CANVAS_ORIGIN,
  CANVAS_URL,
  canvasPageOf,
  canvasRequestAllowed,
  canvasTargetOf,
  handleCanvasProtocol,
  navigationAllowed,
  SHELL_ENTRY_ARGUMENT,
} from './canvas-protocol.mjs';

test('a canvas request goes to the same path and query on the local Vite server', () => {
  assert.equal(
    canvasTargetOf('studio-canvas://canvas/@fs/home/a%20b/page.component.ts?t=12', 4520),
    'http://127.0.0.1:4520/@fs/home/a%20b/page.component.ts?t=12',
  );
  assert.equal(canvasTargetOf(CANVAS_URL, 4520), 'http://127.0.0.1:4520/canvas.html');
});

test('a request to another host of the canvas scheme is refused', () => {
  assert.equal(canvasTargetOf('studio-canvas://elsewhere/canvas.html', 4520), null);
  assert.equal(canvasTargetOf('studio-canvas://canvas:99/canvas.html', 4520), null);
});

const shellEntry = 'http://127.0.0.1:4520/';

test('a subframe navigation stays on the canvas origin', () => {
  const allowed = (url) => navigationAllowed({ url, isMainFrame: false, byShell: false }, shellEntry);
  assert.equal(allowed(shellEntry), false);
  assert.equal(allowed('http://127.0.0.1:4520/canvas.html'), false);
  assert.equal(allowed('data:text/html,x'), false);
  assert.equal(allowed(CANVAS_URL), true);
  assert.equal(allowed(`${CANVAS_ORIGIN}/other.html`), true);
  assert.equal(allowed('studio-canvas://elsewhere/canvas.html'), false);
  assert.equal(allowed('http://127.0.0.1:4521/'), false);
  assert.equal(allowed('https://example.com/'), false);
});

test('the main frame only reloads the shell entry, and only when the shell itself asks', () => {
  const allowed = (url, byShell) => navigationAllowed({ url, isMainFrame: true, byShell }, shellEntry);
  assert.equal(allowed(shellEntry, true), true);
  assert.equal(allowed(`${shellEntry}#frame`, true), true);
  assert.equal(allowed(shellEntry, false), false, 'a frame other than the shell asked');
  assert.equal(allowed('http://127.0.0.1:4520/canvas.html', true), false);
  assert.equal(allowed(`${shellEntry}?other`, true), false);
  assert.equal(allowed(CANVAS_URL, true), false);
  assert.equal(allowed('https://example.com/', true), false);
});

const preloadSource = readFileSync(new URL('./preload.cjs', import.meta.url), 'utf8');

const studioApiOn = (href, argv) => {
  const exposed = {};
  runInNewContext(preloadSource, {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => (exposed[name] = api) }, ipcRenderer: {} }),
    process: { argv },
    location: { href },
  });

  return exposed.studioV3;
};

test('only the shell entry document gets the Studio API', () => {
  const argv = ['electron', `${SHELL_ENTRY_ARGUMENT}${shellEntry}`];
  assert.equal(typeof studioApiOn(shellEntry, argv), 'object');
  assert.equal(typeof studioApiOn(`${shellEntry}#frame`, argv), 'object');
  assert.equal(studioApiOn('http://127.0.0.1:4520/canvas.html', argv), undefined);
  assert.equal(studioApiOn(`${shellEntry}?other`, argv), undefined);
  assert.equal(studioApiOn(CANVAS_URL, argv), undefined);
  assert.equal(studioApiOn(shellEntry, ['electron']), undefined, 'a window without a shell entry');
});

test('the preload hands the shell the canvas URL the protocol serves', () => {
  assert.ok(preloadSource.includes(`canvasUrl: '${CANVAS_URL}'`), 'preload exposes CANVAS_URL');
  assert.ok(preloadSource.includes(`'${SHELL_ENTRY_ARGUMENT}'`), 'preload reads the shell entry main passes');
});

test('the canvas page names the shell origin it may serve in its head', () => {
  const html =
    '<!doctype html>\n<html lang="de">\n  <head>\n    <meta charset="utf-8" />\n  </head><body></body></html>';
  const page = canvasPageOf(html, 'http://127.0.0.1:4520');
  assert.ok(page.includes('<head><meta name="studio-shell-origin" content="http://127.0.0.1:4520" />'), page);
  assert.ok(canvasPageOf(html, 'http://a"b<c').includes('content="http://a&quot;b&lt;c"'));
  assert.equal(canvasPageOf('<body></body>', 'http://127.0.0.1:4520'), '<body></body>');
});

const foldersOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'canvas-protocol-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const workspace = join(dir, 'workspace');
  const design = join(dir, 'project', '.ethlete', 'design');
  const outside = join(dir, 'outside');
  await mkdir(join(workspace, 'libs'), { recursive: true });
  await mkdir(join(design, 'produkt-a', 'pages', 'start'), { recursive: true });
  await mkdir(outside);
  await writeFile(join(workspace, 'libs', 'index.ts'), '');
  await writeFile(join(design, 'produkt-a', 'pages', 'start', 'page.component.ts'), '');
  await writeFile(join(outside, 'secret.txt'), 'secret');
  await symlink(outside, join(design, 'produkt-a', 'linked'));

  return { workspace, design, outside };
};

test('the canvas may load its page, the Studio sources, the Vite client and files inside the given roots', async (t) => {
  const { workspace, design } = await foldersOf(t);
  const allowed = (path, method = 'GET') =>
    canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method }, [workspace, design]);

  for (const path of [
    '/canvas.html',
    '/src/canvas/main.ts',
    '/src/fonts/inter-latin-wght-normal.woff2',
    '/@vite/client',
    '/@id/__x00__@oxc-project+runtime/helpers/decorate.js',
    `/@fs${workspace}/libs/index.ts?v=1`,
    `/@fs${design}/produkt-a/pages/start/page.component.ts?import`,
    `/@fs${design}/produkt-a/pages/start/@ng/component?c=x&t=1`,
  ]) {
    assert.equal(await allowed(path), true, path);
  }
  assert.equal(await allowed('/canvas.html', 'HEAD'), true);
});

test('the canvas cannot reach Vite endpoints, other app files or files outside the given roots', async (t) => {
  const { workspace, design, outside } = await foldersOf(t);
  const allowed = (path, method = 'GET') =>
    canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method }, [workspace, design]);

  for (const path of [
    `/__open-in-editor?file=${workspace}/libs/index.ts`,
    '/',
    '/index.html',
    '/vite.config.mts',
    '/@vite/ping',
    '/@id/node:fs',
    `/@id/${outside}/secret.txt`,
    `/@fs${outside}/secret.txt`,
    `/@fs${workspace}/%2e%2e/outside/secret.txt`,
    `/@fs${workspace}/..%2Foutside/secret.txt`,
    `/@fs${design}/produkt-a/linked/secret.txt`,
    '/src/%2e%2e/vite.config.mts',
    '/src/%E0%A4%A',
  ]) {
    assert.equal(await allowed(path), false, path);
  }
  assert.equal(await allowed('/src/canvas/main.ts', 'POST'), false);
  assert.equal(
    await canvasRequestAllowed({ url: 'studio-canvas://elsewhere/canvas.html', method: 'GET' }, [workspace]),
    false,
  );
});

const devServerOf = async (t, respond) => {
  const hits = [];
  const server = createServer((request, response) => {
    hits.push(request.url);
    respond(request, response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  return { hits, port: server.address().port };
};

const canvasHandlerOf = (port, roots) => {
  let handler;
  handleCanvasProtocol({
    protocol: { handle: (_scheme, handle) => (handler = handle), unhandle: () => undefined },
    net: { fetch: (url, init) => fetch(url, init) },
    port,
    shellOrigin: `http://127.0.0.1:${port}`,
    roots: () => roots,
  });

  return (path) => handler(new Request(`${CANVAS_ORIGIN}${path}`));
};

test('a refused canvas request never reaches the dev server', async (t) => {
  const { workspace, outside } = await foldersOf(t);
  const server = await devServerOf(t, (_request, response) => response.end('served'));
  const serve = canvasHandlerOf(server.port, [workspace]);

  for (const path of [`/__open-in-editor?file=${workspace}/libs/index.ts`, `/@fs${outside}/secret.txt`]) {
    assert.equal((await serve(path)).status, 404, path);
  }
  assert.deepEqual(server.hits, []);
  assert.equal(await (await serve('/src/canvas/main.ts')).text(), 'served');
  assert.deepEqual(server.hits, ['/src/canvas/main.ts']);
});

test('a redirect of the dev server is refused, not followed', async (t) => {
  const { workspace } = await foldersOf(t);
  const server = await devServerOf(t, (request, response) => {
    if (request.url === '/src/canvas/main.ts') {
      response.writeHead(302, { location: `/__open-in-editor?file=${workspace}/libs/index.ts` }).end();
    } else {
      response.end('followed');
    }
  });
  const response = await canvasHandlerOf(server.port, [workspace])('/src/canvas/main.ts');

  assert.notEqual(response.status, 200);
  assert.deepEqual(server.hits, ['/src/canvas/main.ts']);
});
