import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { dirname, join, posix, relative, resolve, sep, win32 } from 'node:path';

const CANVAS_SCHEME = 'studio-canvas';
const CANVAS_HOST = 'canvas';

export const CANVAS_ORIGIN = `${CANVAS_SCHEME}://${CANVAS_HOST}`;
export const CANVAS_URL = `${CANVAS_ORIGIN}/canvas.html`;

const isCanvas = (url) => url.protocol === `${CANVAS_SCHEME}:` && url.host === CANVAS_HOST;

/** The local Vite URL a canvas request is served from, or null for any other host of the scheme. */
export function canvasTargetOf(requestUrl, port) {
  const url = new URL(requestUrl);
  if (!isCanvas(url)) return null;

  return `http://127.0.0.1:${port}${url.pathname}${url.search}`;
}

const FS_PREFIX = '/@fs/';
const OPEN_PATHS = [
  /^\/canvas\.html$/u,
  /^\/@vite\/(?:client|env)$/u,
  /^\/@id\/__x00__/u,
  /^\/src\/(?:canvas|fonts)\//u,
];
const SOURCES_PREFIX = '/src/';
const COMPONENT_UPDATE = '@ng/component';
const CANVAS_ENTRY = 'src/canvas/main.ts';
const SDK_SOURCES = [
  'libs/components/src',
  'libs/components/bracket',
  'libs/core/src',
  'libs/query/src',
  'libs/types/src',
];

/** The folders a canvas `/@fs` request may read: the workspace packages, the SDK sources a design imports, the design folder. */
export const canvasRootsOf = (workspaceRoot, designRoot) => [
  join(workspaceRoot, 'node_modules'),
  ...SDK_SOURCES.map((source) => join(workspaceRoot, source)),
  designRoot,
];

const RELATIVE_IMPORT =
  /\b(?:import|export)\s+(?!type\s)(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"?#]+)['"]|\bimport\s*\(\s*['"](\.{1,2}\/[^'"?#]+)['"]/gu;

const isFile = (path) =>
  stat(path).then(
    (entry) => entry.isFile(),
    () => false,
  );

const moduleFileOf = async (path) => {
  for (const candidate of [path, `${path}.ts`, join(path, 'index.ts')]) {
    if (await isFile(candidate)) return candidate;
  }

  return null;
};

/** The `/src/…` paths of the canvas entry and every app module it imports, directly or through another one. */
export async function canvasModulesOf(appRoot) {
  const sources = join(appRoot, 'src');
  const files = new Set();
  const visit = async (file) => {
    if (!file || files.has(file) || !isInside(file, sources)) return;
    files.add(file);
    const code = file.endsWith('.ts') ? await readFile(file, 'utf8').catch(() => '') : '';
    const imports = [...code.matchAll(RELATIVE_IMPORT)].map(([, specifier, dynamic]) =>
      resolve(dirname(file), specifier ?? dynamic),
    );
    await Promise.all(imports.map(async (path) => visit(await moduleFileOf(path))));
  };
  await visit(join(appRoot, CANVAS_ENTRY));

  return new Set([...files].map((file) => `/${relative(appRoot, file).split(sep).join('/')}`));
}

const decodedPathOf = (pathname) => {
  try {
    const path = decodeURIComponent(pathname);
    const unsafe =
      path.includes('\\') || path.includes('\0') || path.split('/').some((part) => part === '.' || part === '..');

    return unsafe ? null : path;
  } catch {
    return null;
  }
};

const WINDOWS_DRIVE = /^[A-Za-z]:\//u;
const pathsOf = (platform) => (platform === 'win32' ? win32 : posix);

const isInsideOf = (paths) => (path, root) => {
  const [inner, outer] = paths === win32 ? [path.toLowerCase(), root.toLowerCase()] : [path, root];

  return inner === outer || inner.startsWith(outer.endsWith(paths.sep) ? outer : `${outer}${paths.sep}`);
};
const isInside = isInsideOf(pathsOf(process.platform));

/** The file a `/@fs/…` path names: `/@fs/home/a` on POSIX, only a drive path such as `/@fs/C:/a` on Windows. */
const fsFileOf = (path, paths) => {
  const file = path.slice(FS_PREFIX.length);
  if (paths !== win32) return `/${file}`;

  return WINDOWS_DRIVE.test(file) ? win32.normalize(file) : null;
};

const realPathOf = async (path, { paths, realpath: real }) => {
  try {
    return await real(path);
  } catch {
    const parent = paths.dirname(path);
    const realParent = parent === path ? null : await realPathOf(parent, { paths, realpath: real });

    return realParent && paths.join(realParent, paths.basename(path));
  }
};

const MODULES_FOLDER = 'node_modules';
const RESCAN_MS = 1_000;
const linkedPackageScans = new Map();
const PACKAGE_SOURCE = /\.(?:[cm]?[jt]sx?|css|scss|sass|less)$/iu;
const PACKAGE_TEST = /(?:^|\/)(?:__tests__|tests?|__mocks__|fixtures?)(?:\/|$)|\.(?:spec|test|d)\.[^.]+$/iu;

const packageLinksIn = async (modules) => {
  const entries = await readdir(modules, { withFileTypes: true }).catch(() => []);
  const links = [];
  for (const entry of entries) {
    const path = join(modules, entry.name);
    if (!entry.name.startsWith('@')) {
      if (entry.isSymbolicLink()) links.push(path);
      continue;
    }
    const scoped = await readdir(path, { withFileTypes: true }).catch(() => []);
    links.push(
      ...scoped.filter((child) => entry.isSymbolicLink() || child.isSymbolicLink()).map(({ name }) => join(path, name)),
    );
  }

  return links;
};

/** The real folders of the packages a package manager linked into `modules`, never one that holds `modules` itself. */
const linkedPackagesOf = async (modules) => {
  const realModules = await realpath(modules).catch(() => modules);
  const targets = await Promise.all(
    (await packageLinksIn(modules)).map(async (link) => {
      const target = await realpath(link).catch(() => null);
      if (!target || isInside(modules, target) || isInside(realModules, target)) return null;

      return { link, target };
    }),
  );

  return targets.filter(Boolean);
};

const exportTargetsOf = (entry) => {
  if (typeof entry === 'string') return entry.startsWith('./') ? [entry.slice(2)] : [];
  if (!entry || typeof entry !== 'object') return [];

  return Object.values(entry).flatMap(exportTargetsOf);
};

const matchesFilesEntry = (file, entry) => {
  const pattern = entry.replace(/^(?:\.\/|\/)|\/$/gu, '');

  return !!pattern && (posix.matchesGlob(file, pattern) || posix.matchesGlob(file, `${pattern}/**`));
};

const isPackageSource = (file) =>
  PACKAGE_SOURCE.test(file) && !PACKAGE_TEST.test(file) && !file.split('/').some((part) => part.startsWith('.'));

const linkedImportAllowed = async (file, target, entries) => {
  const pending = entries.filter((entry) => typeof entry === 'string').map((entry) => resolve(target, entry));
  const visited = new Set();
  for (const candidate of pending) {
    if (!isInside(candidate, target)) continue;
    const module = await moduleFileOf(candidate);
    const real = module && (await realpath(module).catch(() => null));
    if (!real || !isInside(real, target) || visited.has(real)) continue;
    const source = relative(target, real).split(sep).join('/');
    if (!isPackageSource(source)) continue;
    if (source === file) return true;

    visited.add(real);
    const code = await readFile(real, 'utf8').catch(() => '');
    for (const [, specifier, dynamic] of code.matchAll(RELATIVE_IMPORT)) {
      pending.push(resolve(dirname(real), specifier ?? dynamic));
    }
  }

  return false;
};

const linkedSourceAllowed = async (file, target) => {
  if (!isPackageSource(file)) return false;

  try {
    const manifest = JSON.parse(await readFile(join(target, 'package.json'), 'utf8'));
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return false;

    const entries = [manifest.main ?? (manifest.exports == null ? 'index.js' : null), manifest.module, manifest.style];
    if (entries.some((entry) => typeof entry === 'string' && entry.replace(/^\.\//u, '') === file)) return true;

    const exports = exportTargetsOf(manifest.exports);
    if (exports.some((entry) => new RegExp(`^${entry.split('*').map(RegExp.escape).join('.*')}$`, 'u').test(file)))
      return true;

    if (!Array.isArray(manifest.files)) {
      return linkedImportAllowed(file, target, [...entries, ...exports.filter((entry) => !entry.includes('*'))]);
    }

    const files = manifest.files.filter((entry) => typeof entry === 'string');
    const included = files.filter((entry) => !entry.startsWith('!'));
    const excluded = files.filter((entry) => entry.startsWith('!'));

    return (
      included.some((entry) => matchesFilesEntry(file, entry)) &&
      !excluded.some((entry) => matchesFilesEntry(file, entry.slice(1)))
    );
  } catch {
    return false;
  }
};

const inLinkedPackage = async (real, modules) => {
  let scan = linkedPackageScans.get(modules);
  if (!scan || Date.now() - scan.at >= RESCAN_MS) {
    scan = { at: Date.now(), targets: linkedPackagesOf(modules) };
    linkedPackageScans.set(modules, scan);
  }

  for (const { link, target } of await scan.targets) {
    if (!isInside(real, target)) continue;
    const file = relative(target, real).split(sep).join('/');
    if ((await realpath(link).catch(() => null)) === target && (await linkedSourceAllowed(file, target))) return true;
  }

  return false;
};

const fileAllowed = async (file, roots, fs) => {
  const real = await realPathOf(file, fs);
  if (!real) return false;
  const inside = isInsideOf(fs.paths);
  const assetProduct = /^(.*?\/\.ethlete\/design\/[^/]+)\/assets\//u.exec(file.split(fs.paths.sep).join('/'))?.[1];
  if (assetProduct) {
    const realProduct = await realPathOf(fs.paths.normalize(assetProduct), fs);
    if (!realProduct || !inside(real, fs.paths.join(realProduct, 'assets'))) return false;
  }
  const realRoots = await Promise.all(roots.filter(Boolean).map((root) => realPathOf(root, fs)));
  if (realRoots.some((root) => root && inside(real, root))) return true;
  for (const modules of roots.filter((root) => root && fs.paths.basename(root) === MODULES_FOLDER)) {
    if (await inLinkedPackage(real, modules)) return true;
  }

  return false;
};

const servedPathAllowed = async (path, { roots, modules, fs }) => {
  if (OPEN_PATHS.some((open) => open.test(path))) return true;
  if (path.startsWith(SOURCES_PREFIX)) return (await modules(path)).has(path);
  if (!path.startsWith(FS_PREFIX)) return false;
  const file = fsFileOf(path, fs.paths);

  return !!file && fileAllowed(file, roots, fs);
};

const componentFileOf = (url, appRoot, paths) => {
  const id = url.searchParams.get('c') ?? '';
  const file = id.slice(0, id.lastIndexOf('@'));
  const absolute = paths === win32 ? WINDOWS_DRIVE.test(file) : file.startsWith('/');
  if (!url.pathname.endsWith(`/${COMPONENT_UPDATE}`) || !absolute || decodedPathOf(file) !== file) return null;
  const sources = paths.join(appRoot, 'src');

  return isInsideOf(paths)(paths.normalize(file), sources)
    ? `/${paths.relative(appRoot, file).split(paths.sep).join('/')}`
    : `${FS_PREFIX}${file.replace(/^\//u, '')}`;
};

/**
 * Whether the canvas may load `requestUrl`: its page, the Vite client, the canvas modules and the app modules they
 * import, and through `/@fs` only files in the real `roots` and declared modules and styles of packages linked into a
 * `node_modules` root. An Angular component update is judged by the component file it names. `modules(path)` resolves
 * to the allowed `/src/…` paths; `platform` and `realpath` default to this machine's.
 */
export async function canvasRequestAllowed(
  { url: requestUrl, method },
  { appRoot, roots, modules, platform = process.platform, realpath: real = realpath },
) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  const url = new URL(requestUrl);
  if (!isCanvas(url)) return false;
  const path = decodedPathOf(url.pathname);
  if (!path) return false;
  const fs = { paths: pathsOf(platform), realpath: real };
  // Vite's Angular plugin answers every request whose URL contains the marker, also in its query.
  if (requestUrl.includes(COMPONENT_UPDATE)) {
    const file = componentFileOf(url, appRoot, fs.paths);

    return !!file && servedPathAllowed(file, { roots, modules, fs });
  }

  return servedPathAllowed(path, { roots, modules, fs });
}

const SHELL_ORIGIN_META = 'studio-shell-origin';
const CANVAS_PAGE = '/canvas.html';

const attributeOf = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The canvas page with the shell origin it may serve named in its head; unchanged when it has no head. */
export function canvasPageOf(html, shellOrigin) {
  return html.replace(
    /<head(?:\s[^>]*)?>/iu,
    (head) => `${head}<meta name="${SHELL_ORIGIN_META}" content="${attributeOf(shellOrigin)}" />`,
  );
}

export const SHELL_ENTRY_ARGUMENT = '--studio-shell-entry=';

/**
 * Whether a navigation may go on. The main frame only reloads the shell entry, and only when the shell itself asks;
 * every subframe stays on the canvas origin.
 */
export function navigationAllowed({ url, isMainFrame, byShell }, shellEntry) {
  const destination = new URL(url);
  if (isMainFrame) {
    destination.hash = '';

    return byShell && destination.href === shellEntry;
  }

  return isCanvas(destination);
}

/** Must run before the app is ready: Chromium reads the scheme privileges once at startup. */
export function registerCanvasScheme(protocol) {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: CANVAS_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
  ]);
}

const hmrHostOf = (port) => `127.0.0.1:${port}`;

/** The content security policy of every canvas response: only the canvas origin and the canvas HMR socket on `port`. */
export const canvasPolicyOf = (port) =>
  [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    `connect-src 'self' ws://${hmrHostOf(port)}`,
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');

const LOCAL_SCHEMES = new Set([`${CANVAS_SCHEME}:`, 'data:', 'blob:']);

/**
 * Whether a request may go on. A request of the canvas reaches only the canvas scheme and the canvas HMR socket of
 * `hmr` (`startCanvasHmr`), with its token or bare for the reconnect ping:
 * its frame or one of the frames around it is on the canvas origin (`frameOrigins`, innermost first), or a frameless
 * request of a page names the canvas as its referrer. `frameOrigins` is null for a frame disposed before its request
 * is judged, which counts as the canvas.
 */
export function canvasEgressAllowed({ url, frameOrigins, referrer, fromPage }, hmr) {
  const fromCanvas =
    !frameOrigins ||
    frameOrigins.includes(CANVAS_ORIGIN) ||
    (!frameOrigins.length && fromPage && (referrer ?? '').startsWith(`${CANVAS_ORIGIN}/`));
  if (!fromCanvas) return true;
  const target = new URL(url);
  if (LOCAL_SCHEMES.has(target.protocol)) return target.protocol !== `${CANVAS_SCHEME}:` || isCanvas(target);

  return (
    target.protocol === 'ws:' &&
    target.host === hmrHostOf(hmr.port) &&
    target.pathname === '/' &&
    (target.search === '' || target.search === `?token=${hmr.token}`)
  );
}

const frameOriginsOf = (frame) => {
  const origins = [];
  try {
    for (let current = frame; current; current = current.parent) origins.push(current.origin);
  } catch {
    return null;
  }

  return origins;
};

/** Cancels every request of the canvas that leaves the canvas scheme and the canvas HMR socket of `hmr`. */
export function blockCanvasEgress({ session, hmr }) {
  session.webRequest.onBeforeRequest((details, callback) => {
    const allowed = canvasEgressAllowed(
      {
        url: details.url,
        frameOrigins: frameOriginsOf(details.frame),
        referrer: details.referrer,
        fromPage: details.webContentsId !== undefined,
      },
      hmr,
    );
    callback({ cancel: !allowed });
  });

  return () => session.webRequest.onBeforeRequest(null);
}

// Never Origin: net.fetch runs a CORS check on a forwarded canvas Origin, which Vite does not answer, and every module
// script of the canvas then fails with net::ERR_UNEXPECTED.
const FORWARDED_HEADERS = ['accept', 'if-none-match', 'range', 'sec-fetch-dest'];

const UPGRADE_HEADERS = new Set([
  'connection',
  'upgrade',
  'sec-websocket-key',
  'sec-websocket-version',
  'sec-websocket-protocol',
  'sec-websocket-extensions',
]);

/** Whether the canvas HMR socket takes an upgrade: the Vite HMR socket with the canvas token, or the bare Vite ping. */
export function canvasHmrUpgradeAllowed({ url, headers }, token) {
  const protocol = headers['sec-websocket-protocol'];
  if (protocol === 'vite-ping') return url === '/';
  if (protocol !== 'vite-hmr' || !url?.startsWith('/?token=')) return false;

  const given = Buffer.from(url.slice('/?token='.length));
  const expected = Buffer.from(token);

  return given.length === expected.length && timingSafeEqual(given, expected);
}

const upstreamUpgradeOf = ({ rawHeaders }, vitePort) => {
  const lines = ['GET / HTTP/1.1', `Host: ${hmrHostOf(vitePort)}`];
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (UPGRADE_HEADERS.has(rawHeaders[index].toLowerCase()))
      lines.push(`${rawHeaders[index]}: ${rawHeaders[index + 1]}`);
  }

  return `${lines.join('\r\n')}\r\n\r\n`;
};

/**
 * Starts the canvas's own HMR socket on a free local port, with a token of its own that Vite's socket does not take.
 * An allowed upgrade is passed to the Vite socket on `vitePort` without Origin and token, which Vite takes from a local
 * client; anything else gets a 403. Resolves to `{ port, token, stop }`.
 */
export async function startCanvasHmr({ vitePort, token = randomBytes(18).toString('base64url') }) {
  const server = createServer((_request, response) => response.writeHead(404).end());
  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    if (!canvasHmrUpgradeAllowed(request, token)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');

      return;
    }
    const upstream = connect(Number(vitePort), '127.0.0.1', () => {
      upstream.write(upstreamUpgradeOf(request, vitePort));
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    upstream.on('close', () => socket.destroy());
    socket.on('close', () => upstream.destroy());
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const stop = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });

  return { port: server.address().port, token, stop };
}

const VITE_CLIENT = '/@vite/client';
const CLIENT_SOCKET = [
  [/const hmrPort = \d+;/gu, (hmr) => `const hmrPort = ${hmr.port};`],
  [/const directSocketHost = "[^"]*";/gu, (hmr) => `const directSocketHost = "${hmrHostOf(hmr.port)}/";`],
  [/const wsToken = "[^"]*";/gu, (hmr) => `const wsToken = "${hmr.token}";`],
];

/** The Vite client pointed at the canvas HMR socket of `hmr`, or null when the client does not have the expected form. */
export function canvasClientOf(code, hmr) {
  let client = code;
  for (const [pattern, replacement] of CLIENT_SOCKET) {
    if (client.match(pattern)?.length !== 1) return null;
    client = client.replace(pattern, replacement(hmr));
  }

  return client;
}

const refused = () => new Response(null, { status: 404 });

/**
 * Serves the canvas origin from the local Vite server on `port`, its page naming `shellOrigin` as its one shell, its
 * Vite client on the canvas HMR socket of `hmr`, every response under `canvasPolicyOf(hmr.port)`.
 * `roots()` names the folders a `/@fs` request may read from, `appRoot` the app whose canvas modules it serves; a
 * redirect of the dev server is refused, never followed.
 */
export function handleCanvasProtocol({ protocol, net, port, hmr, shellOrigin, appRoot, roots }) {
  const policy = canvasPolicyOf(hmr.port);
  let known = canvasModulesOf(appRoot);
  const modules = async (path) => {
    const current = await known;
    if (current.has(path)) return current;
    known = canvasModulesOf(appRoot);

    return known;
  };
  const bodyOf = {
    [CANVAS_PAGE]: (html) => canvasPageOf(html, shellOrigin),
    [VITE_CLIENT]: (code) => canvasClientOf(code, hmr),
  };
  protocol.handle(CANVAS_SCHEME, async (request) => {
    const target = canvasTargetOf(request.url, port);
    if (!target || !(await canvasRequestAllowed(request, { appRoot, roots: roots(), modules }))) return refused();
    const rewrite = bodyOf[new URL(request.url).pathname];

    const headers = new Headers(
      FORWARDED_HEADERS.flatMap((name) => (request.headers.has(name) ? [[name, request.headers.get(name)]] : [])),
    );
    if (rewrite) headers.delete('if-none-match');

    let response;
    try {
      response = await net.fetch(target, {
        method: request.method,
        headers,
        redirect: 'error',
        bypassCustomProtocolHandlers: true,
      });
    } catch {
      return new Response(null, { status: 502 });
    }
    const responseHeaders = new Headers(response.headers);
    responseHeaders.set('content-security-policy', policy);
    if (!rewrite || !response.ok) {
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    }
    const body = rewrite(await response.text());
    if (body === null) return new Response(null, { status: 502, headers: { 'content-security-policy': policy } });
    for (const name of ['content-length', 'etag', 'last-modified']) responseHeaders.delete(name);
    responseHeaders.set('cache-control', 'no-store');

    return new Response(body, { status: response.status, headers: responseHeaders });
  });

  return () => protocol.unhandle(CANVAS_SCHEME);
}
