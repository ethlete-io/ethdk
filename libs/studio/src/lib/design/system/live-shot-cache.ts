import { createHash } from 'crypto';
import { readFileSync, utimesSync } from 'fs';
import { join } from 'path';
import { writeCacheEntry } from '../cache-entry';
import { recordCache } from '../timings';
import { liveShotCodeOf } from '../code-hash';
import { STAMP_PATH } from '../stamp';
import { viteCacheOf } from '../vite-cache';
import { browserVersionOf, builtAppHashOf, cacheKeyOf, evictOldestPast } from './compare-cache';
import { FrozenAnimation } from './frozen-animations';
import { Region } from './region-geometry';
import { FetchServed } from './served-cache';

/** A design server answer the app page loaded while it was shot: its path, accept header and the hash of its answer. */
export type ServedAnswer = { path: string; accept: string | null; hash: string };

export type CachedLiveShot = { app: Buffer; regions: Region[]; served: ServedAnswer[] };

export type LiveShotCache = {
  read: (key: string) => CachedLiveShot | null;
  write: (key: string, shot: CachedLiveShot) => void;
};

export const LIVE_APP_SHOTS = 'live-app-shots';

const LIVE_SHOT_LIMIT = 256 * 1024 * 1024;

const hashOf = (body: Buffer | string) => createHash('sha256').update(body).digest('hex');

const STAMP_PID = /,"pid":\d+/;

/**
 * The hash of a design server answer to `path`, status and body, without what differs on every run of the same
 * server: its own host and port, and the process id in its stamp.
 */
export const servedHashOf = (options: { answer: Buffer; server: string; path: string }) => {
  const { answer, server, path } = options;
  const text = answer
    .toString('latin1')
    .replace(new RegExp(`(?:localhost|127\\.0\\.0\\.1|\\[::1\\]):${new URL(server).port}`, 'g'), '');

  return hashOf(new URL(path, server).pathname === STAMP_PATH ? text.replace(STAMP_PID, '') : text);
};

/** The `ServedAnswer` of the answer `status` and `body` to `path` on `server`, as `fetchServedOf` reads it again. */
export const servedAnswerOf = (options: {
  path: string;
  accept: string | null;
  status: number;
  body: Buffer;
  server: string;
}): ServedAnswer => ({
  path: options.path,
  accept: options.accept,
  hash: servedHashOf({
    answer: Buffer.concat([Buffer.from(`${options.status}\0`), options.body]),
    server: options.server,
    path: options.path,
  }),
});

/** The key of one live app shot: every input that draws it except the design server answers, which `served` holds. */
export const liveShotKeyOf = (options: {
  salt: string;
  built: string;
  spec: unknown;
  page: unknown;
  state: unknown;
  size: { width: number; height: number };
  frozen: FrozenAnimation[];
  regions: readonly string[];
  parts: unknown;
  files: readonly string[];
}) =>
  cacheKeyOf([
    options.salt,
    options.built,
    options.spec,
    options.page,
    options.state,
    options.size,
    options.frozen,
    options.regions,
    options.parts,
    options.files.map((file) => {
      try {
        return [file, hashOf(readFileSync(file))];
      } catch {
        return [file, null];
      }
    }),
  ]);

export const createLiveShotCache = (dir: string, limit = LIVE_SHOT_LIMIT): LiveShotCache => ({
  read: (key) => {
    const path = join(dir, `${key}.json`);

    try {
      const entry = JSON.parse(readFileSync(path, 'utf8')) as Partial<
        { key: string; app: string } & Omit<CachedLiveShot, 'app'>
      >;

      if (entry.key !== key || typeof entry.app !== 'string' || !entry.regions || !entry.served) return null;

      const now = new Date();

      utimesSync(path, now, now);

      return { app: Buffer.from(entry.app, 'base64'), regions: entry.regions, served: entry.served };
    } catch {
      return null;
    }
  },
  write: (key, shot) => {
    if (
      writeCacheEntry(dir, {
        name: `${key}.json`,
        text: JSON.stringify({ key, app: shot.app.toString('base64'), regions: shot.regions, served: shot.served }),
      })
    )
      evictOldestPast(dir, limit);
  },
});

const builtHashes = new Map<string, Promise<string>>();

/** The disk cache of live app shots in `target` for the built harness app in `root`, and the parts of its keys. */
export const liveShotCachesOf = (options: { target: string; root: string; browser: string | undefined }) => {
  const built = builtHashes.get(options.root) ?? Promise.resolve().then(() => builtAppHashOf(options.root));

  builtHashes.set(options.root, built);

  return {
    salt: `${liveShotCodeOf()} ${browserVersionOf(options.browser)}`,
    built,
    cache: createLiveShotCache(viteCacheOf(options.target, LIVE_APP_SHOTS)),
  };
};

/**
 * The live app shot under `key` when `fetchServed` still gets the same answer to every design server request the
 * page made, otherwise drawn by `draw` and kept.
 */
export const cachedLiveShotOf = async (options: {
  cache: LiveShotCache | null;
  key: string | null;
  server: string;
  fetchServed: FetchServed;
  draw: () => Promise<CachedLiveShot>;
}): Promise<CachedLiveShot> => {
  const { cache, key } = options;
  const kept = cache && key ? cache.read(key) : null;
  const current =
    kept &&
    (
      await Promise.all(
        kept.served.map(({ path, accept, hash }) =>
          options
            .fetchServed({ url: path, accept })
            .then(
              (served) =>
                served !== null && servedHashOf({ answer: served.body, server: options.server, path }) === hash,
            ),
        ),
      )
    ).every(Boolean);

  recordCache(!!current);

  if (kept && current) return kept;

  const drawn = await options.draw();

  if (cache && key) cache.write(key, drawn);

  return drawn;
};
