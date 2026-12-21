import { realpath } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';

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
const OPEN_PATHS = [/^\/canvas\.html$/u, /^\/@vite\/(?:client|env)$/u, /^\/@id\/__x00__/u, /^\/src\//u];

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

/**
 * Whether the canvas may load `requestUrl`: its page, the Studio sources and Vite client it runs, and through `/@fs`
 * only files whose real path lies in one of `roots`. Vite's own endpoints and every other path are refused.
 */
export async function canvasRequestAllowed({ url: requestUrl, method }, roots) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  const url = new URL(requestUrl);
  if (!isCanvas(url)) return false;
  const path = decodedPathOf(url.pathname);
  if (!path) return false;
  if (OPEN_PATHS.some((open) => open.test(path))) return true;
  if (!path.startsWith(FS_PREFIX)) return false;

  const file = await realPathOf(path.slice(FS_PREFIX.length - 1));
  if (!file) return false;
  const realRoots = await Promise.all(roots.filter(Boolean).map(realPathOf));

  return realRoots.some((root) => root && isInside(file, root));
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

const refused = () => new Response(null, { status: 404 });

/**
 * Serves the canvas origin from the local Vite server on `port`, its page naming `shellOrigin` as its one shell.
 * `roots()` names the folders a `/@fs` request may read from; a redirect of the dev server is refused, never followed.
 */
export function handleCanvasProtocol({ protocol, net, port, shellOrigin, roots }) {
  protocol.handle(CANVAS_SCHEME, async (request) => {
    const target = canvasTargetOf(request.url, port);
    if (!target || !(await canvasRequestAllowed(request, roots()))) return refused();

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
    if (new URL(request.url).pathname !== CANVAS_PAGE || !response.ok) return response;

    const pageHeaders = new Headers(response.headers);
    pageHeaders.delete('content-length');

    return new Response(canvasPageOf(await response.text(), shellOrigin), {
      status: response.status,
      headers: pageHeaders,
    });
  });

  return () => protocol.unhandle(CANVAS_SCHEME);
}
