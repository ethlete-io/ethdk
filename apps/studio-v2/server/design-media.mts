import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, relative, sep } from 'node:path';

const MEDIA_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const isInside = (root: string, file: string) => {
  const path = relative(root, file);

  return !!path && !path.startsWith(`..${sep}`) && path !== '..';
};

/** The media file inside one of `designRoots` that a plain `/@fs/<file>[?v=…]` GET names; else null. */
export const designMediaFileOf = (url: string, designRoots: string[]) => {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (!pathname.startsWith('/@fs/') || [...searchParams.keys()].some((key) => key !== 'v')) return null;

  const file = decodeURIComponent(pathname.slice('/@fs'.length));

  return MEDIA_TYPES[extname(file).toLowerCase()] && designRoots.some((root) => isInside(root, file)) ? file : null;
};

/**
 * Serves the design folders' media under `/@fs` and answers 404 for a file removed before or while it is read.
 * Vite's own `/@fs` serving (sirv) pipes a read stream with no error listener: a file removed between its stat and
 * open throws an unhandled 'error' that ends the dev server (CI run 49120157346, flow-01).
 */
export const designMediaHandler =
  (designRootsOf: () => string[]) => (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    const file = designMediaFileOf(req.url ?? '', designRootsOf());
    if (!file) return next();

    readFile(file).then(
      (bytes) => {
        res.writeHead(200, {
          'content-type': MEDIA_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
          'content-length': bytes.length,
          'cache-control': 'no-cache',
        });
        res.end(req.method === 'HEAD' ? undefined : bytes);
      },
      () => {
        res.writeHead(404);
        res.end();
      },
    );
  };
