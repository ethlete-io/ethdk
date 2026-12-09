import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { readDrawingSort, type SortedDrawing, sortedDrawingsOf } from './drawing-sort.mts';
import {
  type BoardLoader,
  type PageDrawing,
  pageDrawingsOf,
  type PageDrawingsSource,
  switchesOfSource,
} from './page-drawings.mts';
import {
  designRootOf,
  directionKeysOf,
  isDrawn,
  lastRoundOf,
  mergedDirectionOf,
  readJson,
  roundOf,
  type SketchJson,
  sketchDirOf,
} from './sketch-actions.mts';
import { DIRECTION_ENTRY } from './sketch-store.mts';

export type DrawingSortReply = {
  product: string;
  sketch: string;
  part: string | null;
  source: PageDrawingsSource | null;
  rows: SortedDrawing[];
};

const isFolderName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

const switchKeysOf = (entry: string) =>
  existsSync(entry) ? Object.keys(switchesOfSource(readFileSync(entry, 'utf8')) ?? {}) : [];

const directionOwnTestOf = (
  directionDir: string,
  source: PageDrawingsSource,
  mergedSwitchKeys: string[],
): ((drawing: PageDrawing) => boolean) | undefined => {
  if (source === 'cases') {
    const inventory = join(directionDir, 'cases.json');
    if (!existsSync(inventory)) return undefined;
    const addsSwitch = switchKeysOf(join(directionDir, DIRECTION_ENTRY)).some((key) => !mergedSwitchKeys.includes(key));
    if (addsSwitch) return () => false;
    const ids = new Set(readJson<{ id?: string }[]>(inventory).map(({ id }) => id));
    return ({ id }) => ids.has(id);
  }

  const entry = join(directionDir, DIRECTION_ENTRY);
  if (source !== 'switches' || !existsSync(entry)) return undefined;
  const switches = switchesOfSource(readFileSync(entry, 'utf8'));
  if (!switches) return undefined;
  return ({ inputs }) =>
    Object.entries(inputs).every(
      ([key, value]) =>
        Object.hasOwn(switches, key) && switches[key]?.some((own) => JSON.stringify(own) === JSON.stringify(value)),
    );
};

const ownTestOf = (
  sketchDir: string,
  json: SketchJson,
  source: PageDrawingsSource,
  mergedEntry: string,
): ((drawing: PageDrawing) => boolean) | undefined => {
  const mergedSwitchKeys = switchKeysOf(mergedEntry);
  const merged = mergedDirectionOf(sketchDir, json);
  const last = lastRoundOf(json);
  const directions = merged
    ? [merged]
    : directionKeysOf(sketchDir, json).filter((key) => roundOf(json, key) === last && isDrawn(sketchDir, key));
  const tests = directions.map((key) => directionOwnTestOf(join(sketchDir, key), source, mergedSwitchKeys));
  if (!tests.length || tests.some((isOwn) => !isOwn)) return undefined;
  return (drawing) => tests.every((isOwn) => isOwn?.(drawing));
};

/**
 * Every drawing of the merged part that change sketch `sketch` changes, with its destination (null when unsorted,
 * `own` when the merged direction, or without one every drawn direction of the last round, still explains it). No
 * rows when the sketch is no change of a merged part with drawings.
 */
export const drawingSortReplyOf = async (
  designRoot: string,
  product: string,
  sketch: string,
  loadBoard?: BoardLoader,
): Promise<DrawingSortReply> => {
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const file = join(sketchDir, 'sketch.json');
  const json = existsSync(file) ? readJson<SketchJson>(file) : null;
  const part = json?.change?.part ?? null;
  const listed = part ? await pageDrawingsOf(designRoot, product, part, loadBoard) : null;

  return {
    product,
    sketch,
    part,
    source: listed?.source ?? null,
    rows:
      listed && json
        ? sortedDrawingsOf(
            listed.drawings,
            readDrawingSort(sketchDir),
            listed.source,
            ownTestOf(sketchDir, json, listed.source, join(designRoot, product, part ?? '', DIRECTION_ENTRY)),
          )
        : [],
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
