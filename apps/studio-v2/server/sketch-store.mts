import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export const DIRECTION_ENTRY = 'direction.component.ts';

export type DirectionSummary = { key: string; round: string | null; note: string | null; entry: string | null };
export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
};

type SketchJson = {
  target?: string;
  status?: string;
  rounds?: { key: string; title?: string }[];
  variantInfo?: Record<string, { round?: string; note?: string }>;
};

const subdirectories = (path: string) =>
  existsSync(path) ? readdirSync(path).filter((name) => statSync(join(path, name)).isDirectory()) : [];

export const readSketches = (projectRoot: string): SketchSummary[] => {
  const designRoot = join(projectRoot, '.ethlete', 'design');
  return subdirectories(designRoot).flatMap((product) => {
    const sketchesRoot = join(designRoot, product, 'sketches');
    return subdirectories(sketchesRoot)
      .filter((id) => existsSync(join(sketchesRoot, id, 'sketch.json')))
      .map((id) => {
        const sketchRoot = join(sketchesRoot, id);
        const json = JSON.parse(readFileSync(join(sketchRoot, 'sketch.json'), 'utf8')) as SketchJson;
        const info = json.variantInfo ?? {};
        const keys = [
          ...new Set([...Object.keys(info), ...subdirectories(sketchRoot).filter((k) => /^[a-z]$/u.test(k))]),
        ];
        return {
          product,
          id,
          target: json.target ?? null,
          status: json.status ?? null,
          rounds: (json.rounds ?? []).map((round) => ({ key: round.key, title: round.title ?? null })),
          directions: keys.sort().map((key) => {
            const entry = join(sketchRoot, key, DIRECTION_ENTRY);
            return {
              key,
              round: info[key]?.round ?? null,
              note: info[key]?.note ?? null,
              entry: existsSync(entry) ? entry : null,
            };
          }),
        };
      });
  });
};

export const sketchStore = (projectRoot: string): Plugin => ({
  name: 'studio-v2-sketch-store',
  config: () => ({ server: { fs: { allow: [projectRoot] } } }),
  configureServer(server) {
    server.middlewares.use('/api/sketches', (_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(readSketches(projectRoot)));
    });
  },
});
