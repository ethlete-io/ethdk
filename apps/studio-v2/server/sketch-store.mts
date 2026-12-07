import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';
import {
  designRootOf,
  directionKeysOf,
  mergeSketch,
  type NoteOn,
  openNotesOf,
  pickDirection,
  readJson,
  roundOf,
  type SketchJson,
  sketchDirOf,
  startRound,
  subdirectories,
  writeFileMaking,
  writeNote,
  type ActionResult,
} from './sketch-actions.mts';
import { writeAgentLine } from './agent-line.mts';
import { sketchProgress, type SketchProgressTracker } from './sketch-progress.mts';
import { markReady } from './sketch-ready.mts';
import { typeErrorsOf } from './sketch-typecheck.mts';

export const DIRECTION_ENTRY = 'direction.component.ts';

export type DirectionSummary = {
  key: string;
  round: string | null;
  note: string | null;
  entry: string | null;
  revision: number;
};
export type NoteSummary = {
  id: string;
  text: string;
  round: string | null;
  direction: string | null;
  point: { x: number; y: number } | null;
};
export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
  picked: string | null;
  notes: NoteSummary[];
  progress: string[];
};
export type PartSummary = { product: string; part: string; variant: string | null; entry: string };
export type DesignSummary = { sketches: SketchSummary[]; parts: PartSummary[] };

const sketchIdsOf = (designRoot: string, product: string) => {
  const sketchesRoot = join(designRoot, product, 'sketches');

  return subdirectories(sketchesRoot).filter((id) => existsSync(join(sketchesRoot, id, 'sketch.json')));
};

const partsOf = (designRoot: string, product: string): PartSummary[] => {
  const file = join(designRoot, product, 'merged.json');

  if (!existsSync(file)) return [];

  return Object.entries(readJson<Record<string, string | { variant?: string }>>(file)).flatMap(([part, value]) => {
    const entry = join(designRoot, product, part, DIRECTION_ENTRY);

    return existsSync(entry)
      ? [{ product, part, variant: typeof value === 'string' ? null : (value.variant ?? null), entry }]
      : [];
  });
};

export const readDesign = (projectRoot: string, progress?: SketchProgressTracker): DesignSummary => {
  const designRoot = designRootOf(projectRoot);
  const products = subdirectories(designRoot);

  const sketches = products.flatMap((product) =>
    sketchIdsOf(designRoot, product).map((id): SketchSummary => {
      const sketchRoot = sketchDirOf(designRoot, product, id);
      const json = readJson<SketchJson>(join(sketchRoot, 'sketch.json'));
      const state = progress?.stateOf(product, id);

      return {
        product,
        id,
        target: json.target ?? null,
        status: json.status ?? null,
        rounds: (json.rounds ?? [{ key: roundOf(json, ''), title: null }]).map((round) => ({
          key: round.key,
          title: round.title ?? null,
        })),
        directions: directionKeysOf(sketchRoot, json).map((key) => {
          const entry = join(sketchRoot, key, DIRECTION_ENTRY);

          return {
            key,
            round: roundOf(json, key),
            note: json.variantInfo?.[key]?.note ?? null,
            entry: existsSync(entry) ? entry : null,
            revision: state?.revisionOf(key) ?? 0,
          };
        }),
        picked: json.direction?.variant ?? null,
        notes: openNotesOf(designRoot, product, json).map(({ id: noteId, note }) => ({
          id: noteId,
          text: note.text,
          round: note.sketch?.round ?? null,
          direction: note.sketch?.round ? null : (note.sketch?.variant ?? null),
          point: note.point ?? null,
        })),
        progress: state?.steps ?? [],
      };
    }),
  );

  return { sketches, parts: products.flatMap((product) => partsOf(designRoot, product)) };
};

type ActionBody = {
  product?: string;
  sketch?: string;
  text?: string;
  round?: string;
  direction?: string;
  point?: { x: number; y: number };
};

const bodyOf = (req: IncomingMessage) =>
  new Promise<ActionBody>((resolve, reject) => {
    let text = '';

    req.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    req.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}') as ActionBody);
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });

const sendJson = (res: ServerResponse, status: number, value: unknown) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(value));
};

const isFolderName = (name: string) => /^[\w.-]+$/u.test(name) && !/^\.\.?$/u.test(name);

const compilesWith = (server: ViteDevServer) => async (file: string) => {
  for (const module of server.moduleGraph.getModulesByFile(file) ?? []) server.moduleGraph.invalidateModule(module);

  try {
    await server.transformRequest(`/@fs${file}`);

    return true;
  } catch {
    return false;
  }
};

const REVISION_PATH = /^(?:\/@fs)?(\/.+)\.rev-\d+(\.ts)$/u;

const revisedFileOf = (id: string) => {
  const match = REVISION_PATH.exec(id);
  const file = match ? `${match[1]}${match[2]}` : null;

  return file && existsSync(file) ? file : null;
};

/**
 * A direction that failed to compile is imported again under `<name>.rev-<n>.ts`: a query would skip the Angular
 * compiler, whose transform filter only takes ids ending in `.ts`.
 */
export const sketchStore = (projectRoot: string): Plugin => ({
  name: 'studio-v2-sketch-store',
  resolveId(id) {
    return revisedFileOf(id) ? id.replace(/^\/@fs/u, '') : null;
  },
  load(id) {
    const file = revisedFileOf(id);

    if (!file) return null;
    this.addWatchFile(file);

    return readFileSync(file, 'utf8');
  },
  config: () => ({ server: { fs: { allow: [projectRoot] } } }),
  /** The design reload drops a deleted direction from the view; an HMR update would refetch it and get a 404. */
  hotUpdate({ type, file }) {
    return type === 'delete' && file.startsWith(designRootOf(projectRoot)) ? [] : undefined;
  },
  configureServer(server) {
    writeAgentLine(projectRoot);
    const designRoot = designRootOf(projectRoot);
    const progress = sketchProgress({ designRoot, compiles: compilesWith(server) });
    const listeners = new Set<ServerResponse>();
    let pending: ReturnType<typeof setTimeout> | null = null;

    const announce = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        pending = null;
        for (const res of listeners) res.write('data: changed\n\n');
      }, 50);
    };

    const write = (file: string, content: string | Buffer) => {
      progress.own(file, content);
      writeFileMaking(file, content);
    };

    for (const product of subdirectories(designRoot))
      for (const id of sketchIdsOf(designRoot, product))
        progress.know(product, id, join(sketchDirOf(designRoot, product, id), 'sketch.json'));

    server.watcher.add(designRoot);

    let queue = Promise.resolve();

    const onFile = (file: string) => {
      if (!file.startsWith(designRoot)) return;
      queue = queue.then(() => progress.changed(file).catch(() => undefined)).finally(announce);
    };

    server.watcher.on('add', onFile);
    server.watcher.on('change', onFile);
    server.watcher.on('unlink', (file) => file.startsWith(designRoot) && announce());
    server.watcher.on('unlinkDir', (dir) => dir.startsWith(designRoot) && announce());

    server.middlewares.use('/api/design', (_req, res) => sendJson(res, 200, readDesign(projectRoot, progress)));

    server.middlewares.use('/api/events', (req, res) => {
      res.setHeader('content-type', 'text/event-stream');
      res.setHeader('cache-control', 'no-cache');
      res.write(': open\n\n');
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
    });

    const action = (route: string, run: (body: ActionBody & { product: string; sketch: string }) => ActionResult) =>
      server.middlewares.use(route, (req, res, next) => {
        if (req.method !== 'POST') return next();

        bodyOf(req).then(
          (body) => {
            const { product, sketch } = body;
            const result =
              product && sketch && isFolderName(product) && isFolderName(sketch)
                ? run({ ...body, product, sketch })
                : { ok: false as const, reason: 'Produkt und Sketch fehlen.' };

            announce();
            sendJson(res, result.ok ? 200 : 409, result);
          },
          () => sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' }),
        );
      });

    action('/api/note', ({ product, sketch, text, round, direction, point }) => {
      const on: NoteOn | null = round ? { round } : direction ? { direction, ...(point ? { point } : {}) } : null;

      return on
        ? writeNote({ designRoot, product, sketch, on, text: text ?? '', write })
        : { ok: false, reason: 'Die Notiz braucht eine Runde oder eine Richtung.' };
    });
    action('/api/round', ({ product, sketch }) => startRound({ designRoot, product, sketch, write }));
    action('/api/pick', ({ product, sketch, direction }) =>
      pickDirection({ designRoot, product, sketch, direction: direction ?? '', write }),
    );
    action('/api/merge', ({ product, sketch }) =>
      mergeSketch({
        designRoot,
        product,
        sketch,
        isRed: (direction) => progress.stateOf(product, sketch).isRed(direction),
        write,
      }),
    );
    action('/api/ready', ({ product, sketch }) =>
      markReady({
        designRoot,
        product,
        sketch,
        isRed: (direction) => progress.stateOf(product, sketch).isRed(direction),
        typeErrorsOf,
        write,
      }),
    );
  },
});
