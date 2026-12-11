import { mkdirSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import type { Plugin } from 'vite';
import { assetGroupsOf } from './asset-groups.mts';
import { assetCounterOf, assetTargetOf, productAssetsOf, sampleMediaOf } from './product-assets.mts';
import { designRootOf, SDK_PRODUCT } from './sketch-actions.mts';
import { sendJson } from './http.mts';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const isProductName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

/** The product and asset path a `/api/product-assets?product[&path]` request names; null when either is invalid. */
export const assetRequestOf = (url: string, designRootFor: (product: string) => string) => {
  const { searchParams } = new URL(url, 'http://localhost');
  const product = searchParams.get('product') ?? '';
  if (!isProductName(product)) return null;

  const designRoot = designRootFor(product);
  const path = searchParams.get('path');
  if (path === null) return { product, designRoot, target: null };

  const target = assetTargetOf(join(designRoot, product, 'assets'), path);

  return target ? { product, designRoot, target } : null;
};

/** GET lists a product's fixed assets with their users and its sample media by records; PUT writes the body to `assets/<path>`, adding or replacing the file. */
export const productAssetsHandler =
  (designRootFor: (product: string) => string) =>
  (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (req.method !== 'GET' && req.method !== 'PUT') return next();

    const request = assetRequestOf(req.url ?? '', designRootFor);
    if (!request || (req.method === 'PUT') !== (request.target !== null))
      return sendJson(res, 400, { reason: 'Ungültige Anfrage.' });

    const reply = () => {
      const assets = productAssetsOf(request.designRoot, request.product);
      const samples = sampleMediaOf(request.designRoot, request.product);

      return sendJson(res, 200, {
        assets,
        groups: assetGroupsOf(assets),
        samples,
        counter: assetCounterOf(assets.length, samples),
      });
    };
    const { target } = request;
    if (target === null) return reply();
    if (Number(req.headers['content-length'] ?? 0) > MAX_UPLOAD_BYTES)
      return sendJson(res, 413, { reason: 'Die Datei ist größer als 50 MB.' });

    buffer(req).then((bytes) => {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
      reply();
    }, next);
  };

export const productAssetsRoute = (roots: { project: string; sdk: string | null }): Plugin => ({
  name: 'studio-v2-product-assets',
  configureServer(server) {
    server.middlewares.use(
      '/api/product-assets',
      productAssetsHandler((product) => designRootOf(product === SDK_PRODUCT && roots.sdk ? roots.sdk : roots.project)),
    );
  },
});
