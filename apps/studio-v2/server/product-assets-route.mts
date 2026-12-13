import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, posix, relative, sep } from 'node:path';
import { buffer } from 'node:stream/consumers';
import type { Plugin } from 'vite';
import { assetGroupsOf, sourceGroupOf } from './asset-groups.mts';
import { designMediaHandler } from './design-media.mts';
import { GENERATED_DIR, isGeneratedPath, storeSource } from './asset-sources.mts';
import { assetCounterOf, assetTargetOf, productAssetsOf, sampleMediaOf } from './product-assets.mts';
import { SAMPLE_DATA_DIR } from './product-samples.mts';
import { designRootOf, SDK_PRODUCT } from './sketch-actions.mts';
import { sendJson } from './http.mts';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const isProductName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

const isUploadPath = (path: string, folder: string) =>
  !isGeneratedPath(path) && (folder !== SAMPLE_DATA_DIR || !['.ts', '.json'].includes(extname(path).toLowerCase()));

/**
 * The product and file a `/api/product-assets?product[&path][&in=sample-data]` request names; null when either is
 * invalid. An upload goes to `assets/<path>`, or with `in=sample-data` to `sample-data/<path>` (media only).
 */
export const assetRequestOf = (url: string, designRootFor: (product: string) => string) => {
  const { searchParams } = new URL(url, 'http://localhost');
  const product = searchParams.get('product') ?? '';
  if (!isProductName(product)) return null;

  const designRoot = designRootFor(product);
  const folder = searchParams.get('in') === SAMPLE_DATA_DIR ? SAMPLE_DATA_DIR : 'assets';
  const dir = join(designRoot, product, folder);
  const path = searchParams.get('path');
  if (path === null) return { product, designRoot, dir, target: null };

  const target = isUploadPath(path, folder) ? assetTargetOf(dir, path) : null;

  return target ? { product, designRoot, dir, target } : null;
};

/**
 * GET lists a product's fixed assets with their users and its sample media by records; PUT stores the body as
 * `assets/<path>` (or `sample-data/<path>`), with generated sizes for an image source, and replies with its group.
 */
export const productAssetsHandler =
  (designRootFor: (product: string) => string) =>
  (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (req.method !== 'GET' && req.method !== 'PUT') return next();

    const request = assetRequestOf(req.url ?? '', designRootFor);
    if (!request || (req.method === 'PUT') !== (request.target !== null))
      return sendJson(res, 400, { reason: 'Ungültige Anfrage.' });

    const reply = (group?: ReturnType<typeof sourceGroupOf>) => {
      const assets = productAssetsOf(request.designRoot, request.product);
      const samples = sampleMediaOf(request.designRoot, request.product);

      return sendJson(res, 200, {
        assets,
        groups: assetGroupsOf(assets),
        samples,
        counter: assetCounterOf(assets.length, samples),
        ...(group ? { group } : {}),
      });
    };
    const { target } = request;
    if (target === null) return reply();
    if (Number(req.headers['content-length'] ?? 0) > MAX_UPLOAD_BYTES)
      return sendJson(res, 413, { reason: 'Die Datei ist größer als 50 MB.' });

    buffer(req)
      .then((bytes) => storeSource(target, bytes))
      .then(({ sizes }) => {
        const path = relative(request.dir, target).split(sep).join('/');

        reply(
          sourceGroupOf(
            path,
            (sizes ?? []).map(({ file }) => ({ path: posix.join(posix.dirname(path), GENERATED_DIR, file) })),
          ),
        );
      }, next);
  };

export const productAssetsRoute = (roots: { project: string; sdk: string | null }): Plugin => ({
  name: 'studio-v2-product-assets',
  configureServer(server) {
    const designRoots = [roots.project, ...(roots.sdk ? [roots.sdk] : [])].map(designRootOf);

    server.middlewares.use(designMediaHandler(() => designRoots));
    server.middlewares.use(
      '/api/product-assets',
      productAssetsHandler((product) => designRootOf(product === SDK_PRODUCT && roots.sdk ? roots.sdk : roots.project)),
    );
  },
});
