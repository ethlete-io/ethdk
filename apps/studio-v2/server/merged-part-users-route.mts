import type { Plugin } from 'vite';
import { mergedPartUsersOf, partsInPageOrderOf } from './merged-parts.mts';
import { designRootOf } from './sketch-actions.mts';

const isIdentifier = (value: string) => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..';

export const mergedPartUsersRoute = (projectRoot: string): Plugin => ({
  name: 'studio-v2-merged-part-users',
  configureServer(server) {
    const designRoot = designRootOf(projectRoot);

    server.middlewares.use('/api/merged-part-users', (req, res, next) => {
      if (req.method !== 'GET') return next();

      const { searchParams } = new URL(req.url ?? '', 'http://localhost');
      const product = searchParams.get('product') ?? '';
      const part = searchParams.get('part') ?? '';
      const segments = part.split('/');
      res.setHeader('content-type', 'application/json');
      if (!isIdentifier(product) || segments.length !== 2 || !segments.every(isIdentifier)) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ reason: 'Ungültige Anfrage.' }));
      }

      const users = mergedPartUsersOf(designRoot, product).get(part) ?? [];
      const uses = partsInPageOrderOf(designRoot, product, part);
      res.end(JSON.stringify({ product, part, users, uses }));
    });
  },
});
