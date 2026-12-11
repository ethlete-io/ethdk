import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { sendJson } from './http.mts';
import { createProduct, type ProductCreateBody, productBasesOf } from './product-create.mts';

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

/** `GET /api/product` lists each product's base; `POST` creates a product with `{ name, base: 'sdk' | null }`. */
export const productCreateRoute = (projectRoot: string): Plugin => ({
  name: 'studio-v2-product-create',
  configureServer(server) {
    server.middlewares.use('/api/product', (req, res) => {
      if (req.method === 'GET') return sendJson(res, 200, productBasesOf(projectRoot));
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, reason: 'Ungültige Anfrage.' });

      bodyOf(req)
        .then((body) => createProduct(projectRoot, body as ProductCreateBody))
        .then(
          (view) => sendJson(res, 200, view),
          (error: Error) => sendJson(res, 400, { ok: false, reason: error.message }),
        );
    });
  },
});
