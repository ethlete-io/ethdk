import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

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

const realPathOf = async (path) => {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    const realParent = parent === path ? null : await realPathOf(parent);

    return realParent && join(realParent, basename(path));
  }
};

const isInside = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);

const fileAllowed = async (file, roots) => {
  const real = await realPathOf(file);
  if (!real) return false;
  const realRoots = await Promise.all(roots.filter(Boolean).map(realPathOf));

  return realRoots.some((root) => root && isInside(real, root));
};

const servedPathAllowed = async (path, { roots, modules }) => {
  if (OPEN_PATHS.some((open) => open.test(path))) return true;
  if (path.startsWith(SOURCES_PREFIX)) return (await modules(path)).has(path);

  return path.startsWith(FS_PREFIX) && fileAllowed(path.slice(FS_PREFIX.length - 1), roots);
};

const componentFileOf = (url, appRoot) => {
  const id = url.searchParams.get('c') ?? '';
  const file = id.slice(0, id.lastIndexOf('@'));
  if (!url.pathname.endsWith(`/${COMPONENT_UPDATE}`) || !file.startsWith('/') || decodedPathOf(file) !== file) {
    return null;
  }

  return isInside(file, join(appRoot, 'src')) ? `/${relative(appRoot, file)}` : `${FS_PREFIX}${file.slice(1)}`;
};

/**
 * Whether the canvas may load `requestUrl`: its page, the Vite client, the canvas modules and the app modules they
 * import, and through `/@fs` only files whose real path lies in one of `roots`. An Angular component update is judged
 * by the component file it names. `modules(path)` resolves to the allowed `/src/…` paths.
 */
export async function canvasRequestAllowed({ url: requestUrl, method }, { appRoot, roots, modules }) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  const url = new URL(requestUrl);
  if (!isCanvas(url)) return false;
  const path = decodedPathOf(url.pathname);
  if (!path) return false;
  // Vite's Angular plugin answers every request whose URL contains the marker, also in its query.
  if (requestUrl.includes(COMPONENT_UPDATE)) {
    const file = componentFileOf(url, appRoot);

    return !!file && servedPathAllowed(file, { roots, modules });
  }

  return servedPathAllowed(path, { roots, modules });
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

/** The content security policy of every canvas response: only the canvas origin and the HMR socket on `port`. */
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
 * Whether a request may go on. A request of the canvas reaches only the canvas scheme and the HMR socket on `port`:
 * its frame or one of the frames around it is on the canvas origin (`frameOrigins`, innermost first), or a frameless
 * request of a page names the canvas as its referrer. `frameOrigins` is null for a frame disposed before its request
 * is judged, which counts as the canvas.
 */
export function canvasEgressAllowed({ url, frameOrigins, referrer, fromPage }, port) {
  const fromCanvas =
    !frameOrigins ||
    frameOrigins.includes(CANVAS_ORIGIN) ||
    (!frameOrigins.length && fromPage && (referrer ?? '').startsWith(`${CANVAS_ORIGIN}/`));
  if (!fromCanvas) return true;
  const target = new URL(url);
  if (LOCAL_SCHEMES.has(target.protocol)) return target.protocol !== `${CANVAS_SCHEME}:` || isCanvas(target);

  return target.protocol === 'ws:' && target.host === hmrHostOf(port);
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

/** Cancels every request of the canvas that leaves the canvas scheme and the HMR socket on `port`. */
export function blockCanvasEgress({ session, port }) {
  session.webRequest.onBeforeRequest((details, callback) => {
    const allowed = canvasEgressAllowed(
      {
        url: details.url,
        frameOrigins: frameOriginsOf(details.frame),
        referrer: details.referrer,
        fromPage: details.webContentsId !== undefined,
      },
      port,
    );
    callback({ cancel: !allowed });
  });

  return () => session.webRequest.onBeforeRequest(null);
}

const refused = () => new Response(null, { status: 404 });

/**
 * Serves the canvas origin from the local Vite server on `port`, its page naming `shellOrigin` as its one shell, every
 * response under `canvasPolicyOf(port)`.
 * `roots()` names the folders a `/@fs` request may read from, `appRoot` the app whose canvas modules it serves; a
 * redirect of the dev server is refused, never followed.
 */
export function handleCanvasProtocol({ protocol, net, port, shellOrigin, appRoot, roots }) {
  const policy = canvasPolicyOf(port);
  let known = canvasModulesOf(appRoot);
  const modules = async (path) => {
    const current = await known;
    if (current.has(path)) return current;
    known = canvasModulesOf(appRoot);

    return known;
  };
  protocol.handle(CANVAS_SCHEME, async (request) => {
    const target = canvasTargetOf(request.url, port);
    if (!target || !(await canvasRequestAllowed(request, { appRoot, roots: roots(), modules }))) return refused();

    const headers = new Headers(request.headers);
    // net.fetch runs a CORS check on a forwarded canvas Origin, which Vite does not answer: every module script
    // of the canvas then fails with net::ERR_UNEXPECTED.
    headers.delete('origin');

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
    if (new URL(request.url).pathname !== CANVAS_PAGE || !response.ok) {
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    }
    responseHeaders.delete('content-length');

    return new Response(canvasPageOf(await response.text(), shellOrigin), {
      status: response.status,
      headers: responseHeaders,
    });
  });

  return () => protocol.unhandle(CANVAS_SCHEME);
}
