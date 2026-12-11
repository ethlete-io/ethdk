import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, posix } from 'node:path';
import sharp from 'sharp';
import type { AssetDimensions } from './asset-groups.mts';
import { generateSizes } from './generate-sizes.mts';

export const GENERATED_DIR = '.generated';

export const DEFAULT_SOURCE_WIDTHS = [200, 400, 800, 1200, 1600];

const SOURCE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.tif', '.tiff']);

export type SourceSidecar = {
  source: string;
  hash: string;
  dimensions: AssetDimensions;
  widths: number[];
  sizes: { file: string; width: number; height: number }[];
};

export type GeneratedAssetSize = { path: string; width: number; height: number; size: number; url: string };

export type StoredSource = { written: string[]; sizes: SourceSidecar['sizes'] | null };

const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const stemOf = (file: string) => basename(file, extname(file));

const sidecarFileOf = (target: string) => join(dirname(target), GENERATED_DIR, stemOf(target) + '.json');

/** True for a path (relative, `/`-separated) inside a `.generated` folder, which only the size generator writes. */
export const isGeneratedPath = (path: string) => path.split('/').includes(GENERATED_DIR);

export const isSizeSource = (path: string) => SOURCE_EXTENSIONS.has(extname(path).toLowerCase());

const readSidecar = (target: string): SourceSidecar | null => {
  try {
    const sidecar = JSON.parse(readFileSync(sidecarFileOf(target), 'utf8')) as SourceSidecar;

    return sidecar.source === basename(target) ? sidecar : null;
  } catch {
    return null;
  }
};

const isCurrent = (target: string, hash: string, sidecar: SourceSidecar | null) =>
  existsSync(target) &&
  hashOf(readFileSync(target)) === hash &&
  (!isSizeSource(target) ||
    (sidecar?.hash === hash &&
      sidecar.sizes.every(({ file }) => existsSync(join(dirname(target), GENERATED_DIR, file)))));

/**
 * Stores `bytes` at `target` once. A raster image source also gets its sizes as webp in a `.generated` folder next to
 * it, with a `<stem>.json` sidecar keyed by the source's content hash; identical bytes write nothing.
 */
export const storeSource = async (
  target: string,
  bytes: Buffer,
  widths: readonly number[] = DEFAULT_SOURCE_WIDTHS,
): Promise<StoredSource> => {
  const hash = hashOf(bytes);
  const previous = readSidecar(target);
  if (isCurrent(target, hash, previous)) return { written: [], sizes: previous?.sizes ?? null };

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  if (!isSizeSource(target)) return { written: [target], sizes: null };

  const generatedDir = join(dirname(target), GENERATED_DIR);
  const generated = await Promise.all([sharp(bytes).metadata(), generateSizes(bytes, [...widths])]).catch(() => null);
  if (!generated) return { written: [target], sizes: null };

  const [{ width = 0, height = 0 }, generatedSizes] = generated;
  const sizes = generatedSizes.map((size) => ({ ...size, file: `${stemOf(target)}-${size.width}.webp` }));
  const sidecar: SourceSidecar = {
    source: basename(target),
    hash,
    dimensions: { width, height },
    widths: [...widths],
    sizes: sizes.map(({ file, width: sizeWidth, height: sizeHeight }) => ({
      file,
      width: sizeWidth,
      height: sizeHeight,
    })),
  };

  mkdirSync(generatedDir, { recursive: true });
  for (const { file } of previous?.sizes ?? [])
    if (!sizes.some((size) => size.file === file)) rmSync(join(generatedDir, file), { force: true });
  for (const { file, bytes: sizeBytes } of sizes) writeFileSync(join(generatedDir, file), sizeBytes);
  writeFileSync(sidecarFileOf(target), JSON.stringify(sidecar, null, 2) + '\n');

  return {
    written: [target, ...sizes.map(({ file }) => join(generatedDir, file)), sidecarFileOf(target)],
    sizes: sidecar.sizes,
  };
};

/**
 * The generated sizes of the source at `<dir>/<path>`, smallest first, with paths relative to `dir`; null when the
 * file has no sidecar whose hash matches its bytes.
 */
export const generatedSizesOf = (
  dir: string,
  path: string,
  urlOf: (file: string, mtimeMs: number) => string,
): GeneratedAssetSize[] | null => {
  const target = join(dir, path);
  if (!isSizeSource(path)) return null;

  const sidecar = readSidecar(target);
  if (!sidecar || sidecar.hash !== hashOf(readFileSync(target))) return null;

  return sidecar.sizes
    .map(({ file, width, height }) => ({ file: join(dirname(target), GENERATED_DIR, file), width, height }))
    .filter(({ file }) => existsSync(file))
    .map(({ file, width, height }) => {
      const stats = statSync(file);

      return {
        path: posix.join(posix.dirname(path), GENERATED_DIR, basename(file)),
        width,
        height,
        size: stats.size,
        url: urlOf(file, stats.mtimeMs),
      };
    })
    .sort((a, b) => a.width - b.width);
};
