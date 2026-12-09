import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  addSdkCheckout,
  forgetSdkCheckout,
  pickSdkCheckout,
  readSdkCheckouts,
  type SdkCheckouts,
  sdkCheckoutsFileOf,
  sdkCheckoutsViewOf,
} from './sdk-checkouts.mts';

export type SdkCheckoutsAction =
  | { action: 'add'; folder: string }
  | { action: 'pick'; checkout: string | null }
  | { action: 'forget'; checkout: string };

const sendJson = (res: ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
};

const bodyOf = (req: IncomingMessage) =>
  new Promise<unknown>((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    req.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}'));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });

export const applySdkCheckoutsAction = (file: string, project: string, body: SdkCheckoutsAction): SdkCheckouts => {
  if (body.action === 'add') return addSdkCheckout(file, project, String(body.folder ?? ''));
  if (body.action === 'pick') return pickSdkCheckout(file, project, body.checkout ?? null);
  if (body.action === 'forget') return forgetSdkCheckout(file, String(body.checkout ?? ''));

  throw new Error('Ungültige Anfrage.');
};

/**
 * `GET /api/sdk-checkouts` lists the user's SDK checkouts and the one this product uses; `POST` adds, picks or forgets
 * one. When the product's checkout changes, the server restarts, since every plugin reads it once at start.
 */
export const sdkCheckoutsRoute = (
  projectRoot: string,
  sdkRoot: string | null,
  file = sdkCheckoutsFileOf(),
): Plugin => ({
  name: 'studio-v2-sdk-checkouts',
  configureServer(server) {
    server.middlewares.use('/api/sdk-checkouts', (req, res) => {
      if (req.method === 'GET')
        return sendJson(res, 200, { ...sdkCheckoutsViewOf(readSdkCheckouts(file), projectRoot), running: sdkRoot });
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'Ungültige Anfrage.' });

      bodyOf(req)
        .then((body) => applySdkCheckoutsAction(file, projectRoot, body as SdkCheckoutsAction))
        .then(
          (held) => {
            const view = sdkCheckoutsViewOf(held, projectRoot);
            const restarts = view.current !== sdkRoot;
            sendJson(res, 200, { ...view, running: sdkRoot, restarts });
            if (restarts) setTimeout(() => void server.restart(), 50);
          },
          (error: Error) => sendJson(res, 400, { ok: false, reason: error.message }),
        );
    });
  },
});
