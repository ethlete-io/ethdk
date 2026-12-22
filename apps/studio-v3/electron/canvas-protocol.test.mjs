import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect as connectSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import {
  CANVAS_ORIGIN,
  canvasClientOf,
  canvasEgressAllowed,
  canvasHmrUpgradeAllowed,
  canvasModulesOf,
  canvasPageOf,
  canvasPolicyOf,
  canvasRequestPathOf,
  canvasRootsOf,
  canvasTargetOf,
  handleCanvasProtocol,
  navigationAllowed,
  SHELL_ENTRY_ARGUMENT,
  startCanvasHmr,
} from './canvas-protocol.mjs';

const hmr = { port: 4530, token: 'canvas-token' };
const CANVAS_URL = `${CANVAS_ORIGIN}/canvas.html`;
const canvasRequestAllowed = async (request, scope) => !!(await canvasRequestPathOf(request, scope));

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
  assert.ok(preloadSource.includes(`canvasUrl: '${CANVAS_URL}'`), 'preload exposes the canvas URL');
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
  const app = join(workspace, 'apps', 'studio');
  const design = join(dir, 'project', '.ethlete', 'design');
  const outside = join(dir, 'outside');
  const files = {
    [join(app, 'src', 'canvas', 'main.ts')]:
      "import { shared } from '../app/shared';\nimport './canvas.css';\nexport * from './frames';\n",
    [join(app, 'src', 'canvas', 'frames.ts')]: "export const lazy = () => import('../app/lazy');\n",
    [join(app, 'src', 'canvas', 'canvas.css')]: '',
    [join(app, 'src', 'app', 'shared.ts')]:
      "import type { Only } from './type-only';\nimport { deep } from './deep/index';\nexport const shared = 1;\n",
    [join(app, 'src', 'app', 'deep', 'index.ts')]: '',
    [join(app, 'src', 'app', 'lazy.ts')]: '',
    [join(app, 'src', 'app', 'type-only.ts')]: '',
    [join(app, 'src', 'app', 'shell.component.ts')]: '',
    [join(app, 'src', 'fonts', 'inter.woff2')]: '',
    [join(workspace, 'node_modules', 'pkg', 'index.js')]: '',
    [join(workspace, 'node_modules', '.vite', 'deps', 'rxjs.js')]: '',
    [join(workspace, 'libs', 'core', 'src', 'index.ts')]: '',
    [join(workspace, 'libs', 'components', 'bracket', 'index.ts')]: '',
    [join(workspace, 'libs', 'cli', 'src', 'index.ts')]: '',
    [join(workspace, 'libs', 'core', 'package.json')]: '{}',
    [join(workspace, 'secret.txt')]: 'secret',
    [join(design, 'produkt-a', 'pages', 'start', 'page.component.ts')]: '',
    [join(outside, 'secret.txt')]: 'secret',
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  await symlink(outside, join(design, 'produkt-a', 'linked'));
  const sources = { appRoot: app, roots: canvasRootsOf(workspace, design), modules: () => canvasModulesOf(app) };

  return { workspace, app, design, outside, sources };
};

test('the canvas modules are its entry and every app module it imports, without type-only imports', async (t) => {
  const { app } = await foldersOf(t);

  assert.deepEqual([...(await canvasModulesOf(app))].sort(), [
    '/src/app/deep/index.ts',
    '/src/app/lazy.ts',
    '/src/app/shared.ts',
    '/src/canvas/canvas.css',
    '/src/canvas/frames.ts',
    '/src/canvas/main.ts',
  ]);
});

test('a canvas asset stays in its product’s asset folder when resolved', async (t) => {
  const { design, sources } = await foldersOf(t);
  const assets = ['produkt-a', 'produkt-b'].map((product) => join(design, product, 'assets'));
  for (const folder of assets) await mkdir(folder, { recursive: true });
  await writeFile(join(assets[0], 'eigen.png'), '');
  await writeFile(join(assets[1], 'bild.png'), '');
  await symlink(join(assets[1], 'bild.png'), join(assets[0], 'fremd.png'));
  const allowed = (file) => canvasRequestAllowed({ url: `${CANVAS_ORIGIN}/@fs${file}?v=1`, method: 'GET' }, sources);

  assert.equal(await allowed(join(assets[0], 'eigen.png')), true);
  assert.equal(await allowed(join(assets[0], 'fremd.png')), false);
});

test('the canvas may load its page, its modules, the Vite client, packages, SDK sources and the design folder', async (t) => {
  const { workspace, app, design, sources } = await foldersOf(t);
  const allowed = (path, method = 'GET') => canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method }, sources);

  for (const path of [
    '/canvas.html',
    '/src/canvas/main.ts',
    '/src/canvas/design-tailwind.css?frame=a',
    '/src/app/shared.ts?t=1',
    '/src/app/deep/index.ts',
    '/src/fonts/inter.woff2',
    '/@vite/client',
    '/@id/__x00__@oxc-project+runtime/helpers/decorate.js',
    `/@fs${workspace}/node_modules/pkg/index.js?v=1`,
    `/@fs${workspace}/node_modules/.vite/deps/rxjs.js`,
    `/@fs${workspace}/libs/core/src/index.ts`,
    `/@fs${workspace}/libs/components/bracket/index.ts`,
    `/@fs${design}/produkt-a/pages/start/page.component.ts?import`,
    `/@fs${design}/produkt-a/pages/start/@ng/component?c=${encodeURIComponent(`${design}/produkt-a/pages/start/page.component.ts@Page`)}&t=1`,
    `/src/app/@ng/component?c=${encodeURIComponent(`${app}/src/app/shared.ts@Shared`)}&t=1`,
  ]) {
    assert.equal(await allowed(path), true, path);
  }
  assert.equal(await allowed('/canvas.html', 'HEAD'), true);
});

test('the canvas cannot reach Vite endpoints, shell sources, other workspace files or files outside the roots', async (t) => {
  const { workspace, app, design, outside, sources } = await foldersOf(t);
  const allowed = (path, method = 'GET') => canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method }, sources);

  for (const path of [
    `/__open-in-editor?file=${workspace}/libs/core/src/index.ts`,
    '/',
    '/index.html',
    '/vite.config.mts',
    '/@vite/ping',
    '/@id/node:fs',
    `/@id/${outside}/secret.txt`,
    '/src/main.ts',
    '/src/app/shell.component.ts',
    '/src/app/type-only.ts',
    `/@fs${app}/src/app/shell.component.ts`,
    `/@fs${workspace}/secret.txt`,
    `/@fs${workspace}/libs/cli/src/index.ts`,
    `/@fs${workspace}/libs/core/package.json`,
    `/@fs${outside}/secret.txt`,
    `/@fs${workspace}/node_modules/%2e%2e/secret.txt`,
    `/@fs${workspace}/node_modules/..%2Fsecret.txt`,
    `/@fs${design}/produkt-a/linked/secret.txt`,
    '/src/%2e%2e/vite.config.mts',
    '/src/%E0%A4%A',
    `/src/canvas/@ng/component?c=${encodeURIComponent(`${app}/src/app/shell.component.ts@Shell`)}&t=1`,
    `/src/canvas/main.ts?c=${encodeURIComponent(`${app}/src/app/shell.component.ts@Shell`)}&x=@ng/component`,
    `/@fs${design}/produkt-a/pages/start/@ng/component?c=${encodeURIComponent(`${workspace}/secret.txt@X`)}`,
    '/src/canvas/@ng/component?t=1',
  ]) {
    assert.equal(await allowed(path), false, path);
  }
  assert.equal(await allowed('/src/canvas/main.ts', 'POST'), false);
  assert.equal(
    await canvasRequestAllowed({ url: 'studio-canvas://elsewhere/canvas.html', method: 'GET' }, sources),
    false,
  );
});

test('a linked package exposes its declared modules and styles from its real folder', async (t) => {
  const { workspace, app, design, outside, sources } = await foldersOf(t);
  const store = join(dirname(workspace), 'store', 'node_modules');
  const files = {
    [join(store, 'linked', 'package.json')]: '{}',
    [join(store, 'linked', 'index.js')]: '',
    [join(store, '@scope', 'linked', 'package.json')]: JSON.stringify({
      exports: { '.': { import: './dist/index.js' }, './design/*': './design/*.ts' },
      files: ['dist', 'styles/**/*.css', '!dist/internal.js'],
      module: './index.mjs',
      style: './theme.css',
    }),
    [join(store, '@scope', 'linked', 'dist', 'index.js')]: '',
    [join(store, '@scope', 'linked', 'dist', 'helpers.js')]: '',
    [join(store, '@scope', 'linked', 'dist', 'internal.js')]: '',
    [join(store, '@scope', 'linked', 'dist', '.private.js')]: '',
    [join(store, '@scope', 'linked', 'dist', 'README.md')]: '',
    [join(store, '@scope', 'linked', 'design', 'cards', 'sample.ts')]: '',
    [join(store, '@scope', 'linked', 'design', 'sample.spec.ts')]: '',
    [join(store, '@scope', 'linked', 'src', 'unpublished.ts')]: '',
    [join(store, '@scope', 'linked', 'styles', 'parts', 'cards.css')]: '',
    [join(store, '@scope', 'linked', 'index.mjs')]: '',
    [join(store, '@scope', 'linked', 'theme.css')]: '',
    [join(store, 'unlinked', 'package.json')]: '{}',
    [join(store, 'unlinked', 'index.js')]: '',
    [join(workspace, 'package.json')]: '{}',
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  const modules = join(workspace, 'node_modules');
  await mkdir(join(modules, '@scope'), { recursive: true });
  await symlink(join(store, 'linked'), join(modules, 'linked'));
  await symlink(join(store, '@scope', 'linked'), join(modules, '@scope', 'linked'));
  await symlink(outside, join(modules, 'outside'));
  await symlink(workspace, join(modules, 'workspace'));
  const allowed = (path) => canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method: 'GET' }, sources);

  for (const path of [
    `/@fs${store}/linked/index.js?v=1`,
    `/@fs${store}/@scope/linked/dist/index.js`,
    `/@fs${store}/@scope/linked/dist/helpers.js`,
    `/@fs${store}/@scope/linked/design/cards/sample.ts`,
    `/@fs${store}/@scope/linked/styles/parts/cards.css`,
    `/@fs${store}/@scope/linked/index.mjs`,
    `/@fs${store}/@scope/linked/theme.css`,
    `/@fs${workspace}/node_modules/linked/index.js`,
  ]) {
    assert.equal(await allowed(path), true, path);
  }
  for (const path of [
    `/@fs${store}/@scope/linked/dist/README.md`,
    `/@fs${store}/@scope/linked/dist/.private.js`,
    `/@fs${store}/@scope/linked/dist/internal.js`,
    `/@fs${store}/@scope/linked/design/sample.spec.ts`,
    `/@fs${workspace}/node_modules/@scope/linked/src/unpublished.ts`,
    `/@fs${store}/unlinked/index.js`,
    `/@fs${outside}/secret.txt`,
    `/@fs${workspace}/node_modules/outside/secret.txt`,
    `/@fs${workspace}/secret.txt`,
    `/@fs${workspace}/node_modules/workspace/secret.txt`,
    `/@fs${app}/src/app/shell.component.ts`,
    `/@fs${design}/produkt-a/linked/secret.txt`,
  ]) {
    assert.equal(await allowed(path), false, path);
  }
});

test('a linked package without a files list can load its relative module dependencies inside its root', async (t) => {
  const { workspace, outside, sources } = await foldersOf(t);
  const linked = join(dirname(workspace), 'linked');
  const files = {
    [join(linked, 'package.json')]: JSON.stringify({ main: './index.js' }),
    [join(linked, 'index.js')]: "export { helper } from './helper.js';",
    [join(linked, 'helper.js')]: "export { helper } from './source/value.js';",
    [join(linked, 'source', 'value.js')]: 'export const helper = 1;',
    [join(linked, 'unused.js')]: '',
    [join(outside, 'private.js')]: '',
  };
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  await symlink(linked, join(workspace, 'node_modules', 'linked'));
  await symlink(join(outside, 'private.js'), join(linked, 'private.js'));
  const allowed = (file) =>
    canvasRequestAllowed({ url: `${CANVAS_ORIGIN}/@fs${pathToFileURL(file).pathname}`, method: 'GET' }, sources);

  for (const file of ['index.js', 'helper.js', 'source/value.js']) {
    assert.equal(await allowed(join(linked, file)), true, file);
  }
  for (const file of ['unused.js', '../outside/private.js', 'private.js']) {
    assert.equal(await allowed(join(linked, file)), false, file);
  }
});

test('workspace links allow component design exports and refuse CLI documentation and unpublished sources', async () => {
  const workspace = fileURLToPath(new URL('../../../', import.meta.url));
  const appRoot = join(workspace, 'apps', 'studio-v3');
  const roots = canvasRootsOf(workspace);
  const cli = await realpath(join(workspace, 'node_modules', '@ethlete', 'cli'));
  const components = await realpath(join(workspace, 'node_modules', '@ethlete', 'components'));
  const allowed = (file) =>
    canvasRequestAllowed(
      { url: `${CANVAS_ORIGIN}/@fs${pathToFileURL(file).pathname}`, method: 'GET' },
      { appRoot, roots },
    );

  assert.equal(await allowed(join(components, 'design', 'card.ts')), true);
  assert.equal(await allowed(join(components, 'design', 'table.spec.ts')), false);
  assert.equal(await allowed(join(cli, 'README.md')), false);
  assert.equal(await allowed(join(cli, 'src', 'index.ts')), false);
});

test('on Windows the canvas reads /@fs drive paths by the same rules as POSIX paths', async () => {
  const link = 'D:\\project\\.ethlete\\design\\produkt-a\\linked';
  const sources = {
    appRoot: 'C:\\ws\\apps\\studio',
    roots: ['C:\\ws\\node_modules', 'C:\\ws\\libs\\core\\src', 'D:\\project\\.ethlete\\design'],
    modules: async () => new Set(['/src/canvas/main.ts', '/src/app/shared.ts']),
    platform: 'win32',
    realpath: async (path) =>
      path.toLowerCase().startsWith(link.toLowerCase()) ? `E:\\outside${path.slice(link.length)}` : path,
  };
  const allowed = (path) => canvasRequestAllowed({ url: `${CANVAS_ORIGIN}${path}`, method: 'GET' }, sources);
  const component = (file) => `@ng/component?c=${encodeURIComponent(`${file}@Page`)}&t=1`;

  for (const path of [
    '/@fs/C:/ws/node_modules/pkg/index.js?v=1',
    '/@fs/c:/ws/libs/core/src/index.ts',
    '/@fs/C:/WS/NODE_MODULES/pkg/index.js',
    '/@fs/D:/project/.ethlete/design/produkt-a/pages/start/page.component.ts?import',
    `/@fs/D:/project/.ethlete/design/produkt-a/pages/start/${component('D:/project/.ethlete/design/produkt-a/pages/start/page.component.ts')}`,
    `/src/app/${component('C:/ws/apps/studio/src/app/shared.ts')}`,
  ]) {
    assert.equal(await allowed(path), true, path);
  }
  for (const path of [
    '/@fs/C:/ws/secret.txt',
    '/@fs/C:/ws/libs/cli/src/index.ts',
    '/@fs/C:/ws/node_modules_x/pkg/index.js',
    '/@fs/E:/outside/secret.txt',
    '/@fs/D:/project/.ethlete/design/produkt-a/linked/secret.txt',
    '/@fs/C:/ws/node_modules/%2e%2e/secret.txt',
    '/@fs/C:%5Cws%5Csecret.txt',
    '/@fs/ws/node_modules/pkg/index.js',
    '/@fs//server/share/node_modules/pkg/index.js',
    '/@fs/C:ws/node_modules/pkg/index.js',
    `/src/app/${component('C:/ws/apps/studio/src/app/shell.component.ts')}`,
    `/@fs/D:/project/.ethlete/design/produkt-a/pages/start/${component('C:/ws/secret.txt')}`,
    `/src/app/${component('/ws/apps/studio/src/app/shared.ts')}`,
  ]) {
    assert.equal(await allowed(path), false, path);
  }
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

const canvasHandlerOf = (port, { appRoot, roots }, fetchUpstream = fetch) => {
  let handler;
  handleCanvasProtocol({
    protocol: { handle: (_scheme, handle) => (handler = handle), unhandle: () => undefined },
    net: { fetch: fetchUpstream },
    port,
    hmr,
    shellOrigin: `http://127.0.0.1:${port}`,
    appRoot,
    roots: () => roots,
  });

  return (path) => handler(new Request(`${CANVAS_ORIGIN}${path}`));
};

test('a linked canvas image is served from its validated file with the version query intact', async (t) => {
  const { design, sources } = await foldersOf(t);
  const assets = join(design, 'produkt-a', 'assets');
  await mkdir(assets);
  const file = join(assets, 'cover image.png');
  const link = join(assets, 'cover.png');
  await writeFile(file, 'image');
  await symlink(file, link);
  const fsPath = (file) => `/@fs${pathToFileURL(file).pathname}`;
  const hits = [];
  const serve = canvasHandlerOf(4520, sources, async (url) => {
    hits.push(url);

    return new Response('served');
  });

  assert.equal((await serve(`${fsPath(link)}?v=1`)).status, 200);
  assert.deepEqual(hits, [`http://127.0.0.1:4520${fsPath(await realpath(file))}?v=1`]);
});

test('a refused canvas request never reaches the dev server', async (t) => {
  const { workspace, outside, sources } = await foldersOf(t);
  const server = await devServerOf(t, (_request, response) => response.end('served'));
  const serve = canvasHandlerOf(server.port, sources);

  for (const path of [
    `/__open-in-editor?file=${workspace}/secret.txt`,
    `/@fs${outside}/secret.txt`,
    `/@fs${workspace}/secret.txt`,
    '/src/app/shell.component.ts',
  ]) {
    assert.equal((await serve(path)).status, 404, path);
  }
  assert.deepEqual(server.hits, []);
  assert.equal(await (await serve('/src/canvas/main.ts')).text(), 'served');
  assert.deepEqual(server.hits, ['/src/canvas/main.ts']);
});

test('a canvas request reaches the dev server with only the headers Vite reads', async (t) => {
  const { sources } = await foldersOf(t);
  const seen = [];
  const server = await devServerOf(t, (request, response) => {
    seen.push(request.headers);
    response.end('served');
  });
  let handler;
  handleCanvasProtocol({
    protocol: { handle: (_scheme, handle) => (handler = handle), unhandle: () => undefined },
    net: { fetch: (url, init) => fetch(url, init) },
    port: server.port,
    hmr,
    shellOrigin: `http://127.0.0.1:${server.port}`,
    appRoot: sources.appRoot,
    roots: () => sources.roots,
  });
  const forwarded = { accept: 'text/css', 'if-none-match': 'W/"1"', range: 'bytes=0-1', 'sec-fetch-dest': 'style' };
  await handler(
    new Request(`${CANVAS_ORIGIN}/src/canvas/main.ts`, {
      headers: {
        ...forwarded,
        cookie: 'shell=secret',
        authorization: 'Bearer secret',
        origin: CANVAS_ORIGIN,
        referer: `${CANVAS_ORIGIN}/canvas.html`,
        'x-forwarded-host': 'elsewhere.invalid',
        'x-studio-secret': 'secret',
      },
    }),
  );

  assert.equal(seen.length, 1);
  for (const [name, value] of Object.entries(forwarded)) assert.equal(seen[0][name], value, name);
  for (const name of ['cookie', 'authorization', 'origin', 'referer', 'x-forwarded-host', 'x-studio-secret']) {
    assert.equal(seen[0][name], undefined, name);
  }
});

test('a redirect of the dev server is refused, not followed', async (t) => {
  const { workspace, sources } = await foldersOf(t);
  const server = await devServerOf(t, (request, response) => {
    if (request.url === '/src/canvas/main.ts') {
      response.writeHead(302, { location: `/__open-in-editor?file=${workspace}/secret.txt` }).end();
    } else {
      response.end('followed');
    }
  });
  const response = await canvasHandlerOf(server.port, sources)('/src/canvas/main.ts');

  assert.notEqual(response.status, 200);
  assert.deepEqual(server.hits, ['/src/canvas/main.ts']);
});

test('every canvas response, its page and its modules, carries the canvas policy', async (t) => {
  const { sources } = await foldersOf(t);
  const server = await devServerOf(t, (_request, response) => response.end('<html><head></head></html>'));
  const serve = canvasHandlerOf(server.port, sources);

  for (const path of ['/canvas.html', '/src/canvas/main.ts']) {
    assert.equal((await serve(path)).headers.get('content-security-policy'), canvasPolicyOf(hmr.port), path);
  }
  assert.match(canvasPolicyOf(4520), /connect-src 'self' ws:\/\/127\.0\.0\.1:4520(?:;|$)/u);
  assert.match(canvasPolicyOf(4520), /default-src 'self'/u);
});

test('a request of the canvas reaches only the canvas scheme and its own HMR socket, not the Vite socket', () => {
  const fromCanvas = (url, frameOrigins = [CANVAS_ORIGIN, 'http://127.0.0.1:4520']) =>
    canvasEgressAllowed({ url, frameOrigins, referrer: '', fromPage: true }, hmr);

  for (const url of [
    `${CANVAS_ORIGIN}/src/canvas/main.ts`,
    'data:image/png;base64,AA',
    'blob:studio-canvas://canvas/1',
  ]) {
    assert.equal(fromCanvas(url), true, url);
  }
  assert.equal(fromCanvas('ws://127.0.0.1:4530/?token=canvas-token'), true, 'the canvas HMR socket');
  assert.equal(fromCanvas('ws://127.0.0.1:4530/'), true, 'the Vite reconnect ping');
  for (const url of [
    'ws://127.0.0.1:4520/?token=t',
    'ws://127.0.0.1:4520/',
    'ws://127.0.0.1:4530/?token=t',
    'ws://127.0.0.1:4530/socket?token=canvas-token',
    'ws://127.0.0.1:4530/?token=canvas-token&x=1',
    'http://127.0.0.1:4521/fetch',
    'ws://127.0.0.1:4521/socket',
    'http://127.0.0.1:4520/__open-in-editor?file=/x',
    'https://example.invalid/image.png',
    'wss://127.0.0.1:4520/',
    'studio-canvas://other/canvas.html',
  ]) {
    assert.equal(fromCanvas(url), false, url);
  }
  assert.equal(
    fromCanvas('http://127.0.0.1:4521/sandboxed', ['null', CANVAS_ORIGIN, 'http://127.0.0.1:4520']),
    false,
    'a frame inside the canvas is the canvas',
  );
  assert.equal(fromCanvas('http://127.0.0.1:4521/gone', null), false, 'a disposed frame counts as the canvas');
  assert.equal(
    canvasEgressAllowed(
      {
        url: 'http://127.0.0.1:4521/worker',
        frameOrigins: [],
        referrer: `${CANVAS_ORIGIN}/canvas.html`,
        fromPage: true,
      },
      hmr,
    ),
    false,
    'a frameless request of a page with the canvas as referrer is the canvas',
  );
});

test('a request of the shell or of the canvas proxy goes on', () => {
  const allowed = (url, frameOrigins, extra = {}) =>
    canvasEgressAllowed({ url, frameOrigins, referrer: '', fromPage: true, ...extra }, hmr);

  assert.equal(allowed('http://127.0.0.1:4520/src/main.ts', ['http://127.0.0.1:4520']), true);
  assert.equal(allowed('https://example.invalid/', ['http://127.0.0.1:4520']), true);
  assert.equal(
    allowed('http://127.0.0.1:4520/src/canvas/main.ts', [], {
      referrer: `${CANVAS_ORIGIN}/canvas.html`,
      fromPage: false,
    }),
    true,
    'the proxy forwards the canvas referrer from the main process',
  );
});

const upgradeOf = (port, path, protocol) =>
  new Promise((resolve) => {
    const socket = connectSocket(port, '127.0.0.1', () =>
      socket.write(
        [
          `GET ${path} HTTP/1.1`,
          `Host: 127.0.0.1:${port}`,
          'Connection: Upgrade',
          'Upgrade: websocket',
          'Sec-WebSocket-Version: 13',
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
          `Sec-WebSocket-Protocol: ${protocol}`,
          `Origin: ${CANVAS_ORIGIN}`,
          'Cookie: shell=secret',
          '',
          '',
        ].join('\r\n'),
      ),
    );
    let reply = '';
    socket.on('data', (chunk) => {
      reply += chunk;
      if (reply.includes('\r\n\r\n')) {
        socket.destroy();
        resolve(reply.split('\r\n')[0]);
      }
    });
    socket.on('error', () => resolve('error'));
    socket.on('close', () => resolve(reply.split('\r\n')[0] || 'closed'));
  });

test('the canvas HMR socket takes only its own token or the bare ping, and hands Vite neither origin nor token', async (t) => {
  const upstream = [];
  const viteServer = createServer();
  viteServer.on('upgrade', (request, socket) => {
    upstream.push({ url: request.url, headers: request.headers });
    socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
  });
  await new Promise((resolve) => viteServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => viteServer.close(resolve)));
  const canvasHmr = await startCanvasHmr({ vitePort: viteServer.address().port, token: 'canvas-token' });
  t.after(() => canvasHmr.stop());

  assert.equal(await upgradeOf(canvasHmr.port, '/?token=canvas-token', 'vite-hmr'), 'HTTP/1.1 101 Switching Protocols');
  assert.equal(await upgradeOf(canvasHmr.port, '/', 'vite-ping'), 'HTTP/1.1 101 Switching Protocols');
  for (const [path, protocol] of [
    ['/?token=shell-token', 'vite-hmr'],
    ['/', 'vite-hmr'],
    ['/?token=canvas-token&x=1', 'vite-hmr'],
    ['/other?token=canvas-token', 'vite-hmr'],
    ['/?token=canvas-token', 'other'],
    ['/?token=canvas-token', 'vite-ping'],
  ]) {
    assert.equal(await upgradeOf(canvasHmr.port, path, protocol), 'HTTP/1.1 403 Forbidden', `${path} ${protocol}`);
  }
  assert.deepEqual(
    upstream.map(({ url, headers }) => [url, headers.origin, headers.cookie, headers['sec-websocket-protocol']]),
    [
      ['/', undefined, undefined, 'vite-hmr'],
      ['/', undefined, undefined, 'vite-ping'],
    ],
  );
  assert.equal(
    canvasHmrUpgradeAllowed(
      { url: '/?token=canvas-tokeX', headers: { 'sec-websocket-protocol': 'vite-hmr' } },
      'canvas-token',
    ),
    false,
  );
});

test('the HMR validator refuses targets outside the two request forms', () => {
  const allowed = (url, protocol) =>
    canvasHmrUpgradeAllowed({ url, headers: { 'sec-websocket-protocol': protocol } }, 'canvas-token');

  for (const target of ['/?', '//', '///', '/#fragment', '/nested/..', 'http://example.test/']) {
    for (const protocol of ['vite-ping', 'vite-hmr']) {
      assert.equal(allowed(target, protocol), false, target);
    }
  }
  assert.equal(allowed('/?token=canvas-token#fragment', 'vite-hmr'), false);
  assert.equal(allowed('/', 'vite-ping'), true);
  assert.equal(allowed('/?token=canvas-token', 'vite-hmr'), true);
});

test('the canvas gets a Vite client that connects to its own HMR socket with its own token', async (t) => {
  const { sources } = await foldersOf(t);
  const viteClient =
    'const hmrPort = 4520;\nconst directSocketHost = "127.0.0.1:4520/";\nconst wsToken = "shell-token";\n';
  const server = await devServerOf(t, (_request, response) =>
    response.writeHead(200, { etag: 'W/"1"' }).end(viteClient),
  );
  const response = await canvasHandlerOf(server.port, sources)('/@vite/client');
  const client = await response.text();

  assert.equal(
    client,
    'const hmrPort = 4530;\nconst directSocketHost = "127.0.0.1:4530/";\nconst wsToken = "canvas-token";\n',
  );
  assert.equal(response.headers.get('etag'), null);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(canvasClientOf('const hmrPort = 4520;', hmr), null, 'a client without the expected form is refused');
});
