import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { readDrawingSort, type SortedDrawing, sortedDrawingsOf } from './drawing-sort.mts';
import { type BoardLoader, pageDrawingsOf, type PageDrawingsSource } from './page-drawings.mts';
import { designRootOf, readJson, type SketchJson, sketchDirOf } from './sketch-actions.mts';

export type DrawingSortReply = {
  product: string;
  sketch: string;
  part: string | null;
  source: PageDrawingsSource | null;
  rows: SortedDrawing[];
};

const isFolderName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

/**
 * Every drawing of the merged part that change sketch `sketch` changes, with its destination (null when unsorted).
 * No rows when the sketch is no change of a merged part with drawings.
 */
export const drawingSortReplyOf = async (
  designRoot: string,
  product: string,
  sketch: string,
  loadBoard?: BoardLoader,
): Promise<DrawingSortReply> => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  const part = existsSync(file) ? (readJson<SketchJson>(file).change?.part ?? null) : null;
  const listed = part ? await pageDrawingsOf(designRoot, product, part, loadBoard) : null;

  return {
    product,
    sketch,
    part,
    source: listed?.source ?? null,
    rows: listed ? sortedDrawingsOf(listed.drawings, readDrawingSort(sketchDir), listed.source) : [],
  };
};

export const drawingSortRoute = (projectRoot: string): Plugin => ({
  name: 'studio-v2-drawing-sort',
  configureServer(server) {
    const designRoot = designRootOf(projectRoot);

    server.middlewares.use('/api/drawing-sort', (req, res, next) => {
      if (req.method !== 'GET') return next();

      const { searchParams } = new URL(req.url ?? '', 'http://localhost');
      const product = searchParams.get('product') ?? '';
      const sketch = searchParams.get('sketch') ?? '';
      res.setHeader('content-type', 'application/json');
      if (!isFolderName(product) || !isFolderName(sketch)) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ reason: 'Ungültige Anfrage.' }));
      }

      drawingSortReplyOf(designRoot, product, sketch, (entry) => server.ssrLoadModule(entry)).then(
        (reply) => res.end(JSON.stringify(reply)),
        next,
      );
    });
  },
});
