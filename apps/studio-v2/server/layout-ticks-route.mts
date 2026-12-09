import type { IncomingMessage, ServerResponse } from 'node:http';
import { type LayoutTicks, type LayoutTicksMode, layoutTicksOf, type LayoutTicksTarget } from './layout-ticks.mts';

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

/**
 * Answers with the measured `LayoutTicks` of the requested direction, or null when Studio cannot render it. Requests for
 * the same direction share one sweep: the sweep's own page renders the frei cell, which asks for the same ticks.
 */
export const layoutTicksHandler = (designRootOf: (product: string) => string) => {
  const sweeps = new Map<string, Promise<LayoutTicks | null>>();

  return (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (req.method !== 'GET') return next();

    const request = layoutTicksRequestOf(req.url ?? '');
    if (!request) return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

    const key = JSON.stringify(request);
    const sweep =
      sweeps.get(key) ??
      layoutTicksOf(designRootOf(request.product), request.product, request.target, request.mode).finally(() =>
        sweeps.delete(key),
      );
    sweeps.set(key, sweep);
    sweep.then((ticks) => sendJson(res, 200, ticks), next);
  };
};
