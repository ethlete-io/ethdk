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

/** Whether a window or frame may navigate to `url`: only the shell origin and the canvas origin. */
export function navigationAllowed(url, shellOrigin) {
  const destination = new URL(url);

  return destination.origin === shellOrigin || isCanvas(destination);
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

/** Serves the canvas origin from the local Vite server on `port`. */
export function handleCanvasProtocol({ protocol, net, port }) {
  protocol.handle(CANVAS_SCHEME, (request) => {
    const target = canvasTargetOf(request.url, port);
    if (!target) return new Response(null, { status: 404 });

    return net.fetch(target, { method: request.method, headers: request.headers, bypassCustomProtocolHandlers: true });
  });

  return () => protocol.unhandle(CANVAS_SCHEME);
}
