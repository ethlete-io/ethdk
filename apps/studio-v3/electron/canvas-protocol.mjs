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
 * a subframe stays on the shell origin and the canvas origin.
 */
export function navigationAllowed({ url, isMainFrame, byShell }, shellEntry) {
  const destination = new URL(url);
  if (isMainFrame) {
    destination.hash = '';

    return byShell && destination.href === shellEntry;
  }

  return destination.origin === new URL(shellEntry).origin || isCanvas(destination);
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

/** Serves the canvas origin from the local Vite server on `port`, its page naming `shellOrigin` as its one shell. */
export function handleCanvasProtocol({ protocol, net, port, shellOrigin }) {
  protocol.handle(CANVAS_SCHEME, async (request) => {
    const target = canvasTargetOf(request.url, port);
    if (!target) return new Response(null, { status: 404 });

    const headers = new Headers(request.headers);
    // net.fetch runs a CORS check on a forwarded canvas Origin, which Vite does not answer: every module script
    // of the canvas then fails with net::ERR_UNEXPECTED.
    headers.delete('origin');

    const response = await net.fetch(target, { method: request.method, headers, bypassCustomProtocolHandlers: true });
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
