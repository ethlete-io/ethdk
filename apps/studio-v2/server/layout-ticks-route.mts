import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { type LayoutTicksMode, layoutTicksOf, type LayoutTicksTarget } from './layout-ticks.mts';
import { designRootOf } from './sketch-actions.mts';

export type LayoutTicksRequest = { product: string; target: LayoutTicksTarget; mode: LayoutTicksMode };

const isFolderName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

const isMode = (mode: string): mode is LayoutTicksMode => mode === 'page' || mode === 'container';

/** The sketch direction a `/api/layout-ticks?product&sketch&direction[&mode]` request asks for; null when invalid. */
export const layoutTicksRequestOf = (url: string): LayoutTicksRequest | null => {
  const { searchParams } = new URL(url, 'http://localhost');
  const product = searchParams.get('product') ?? '';
  const sketch = searchParams.get('sketch') ?? '';
  const direction = searchParams.get('direction') ?? '';
  const mode = searchParams.get('mode') ?? 'page';
  if (![product, sketch, direction].every(isFolderName) || !isMode(mode)) return null;

  return { product, target: { sketch, direction }, mode };
};

const sendJson = (res: ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

/** Answers with the measured `LayoutTicks` of the requested direction, or null when Studio cannot render it. */
export const layoutTicksHandler =
  (designRoot: string) => (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (req.method !== 'GET') return next();

    const request = layoutTicksRequestOf(req.url ?? '');
    if (!request) return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

    layoutTicksOf(designRoot, request.product, request.target, request.mode).then(
      (ticks) => sendJson(res, 200, ticks),
      next,
    );
  };

export const layoutTicksRoute = (projectRoot: string): Plugin => ({
  name: 'studio-v2-layout-ticks',
  configureServer(server) {
    server.middlewares.use('/api/layout-ticks', layoutTicksHandler(designRootOf(projectRoot)));
  },
});
