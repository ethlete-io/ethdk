import { dirname, extname, posix } from 'node:path';

export type AssetDimensions = { width: number; height: number };

export type AssetGroupMember = { path: string; kind: string; dimensions: AssetDimensions | null };

export type AssetGroup = { name: string; derived: boolean; paths: string[] };

const SIZE_SUFFIXES = [/-klein$/iu, /-gro(?:ss|ß)$/iu, /-\d+w$/iu, /@[23]x$/iu];

const sizeStemOf = (stem: string) => {
  const suffix = SIZE_SUFFIXES.find((pattern) => pattern.test(stem));

  return suffix ? stem.replace(suffix, '') : null;
};

/**
 * Groups the image files that are sizes of one image, by file name only (`-klein`, `-gross`, `-<n>w`, `@2x`/`@3x`
 * after the base name, same folder and extension). Singles stay groups of one; a group is derived when it has
 * several files. Members keep their input order.
 */
export const assetGroupsOf = (assets: readonly AssetGroupMember[]): AssetGroup[] => {
  const groups = new Map<string, string[]>();

  for (const { path, kind } of assets) {
    if (kind !== 'image') continue;

    const extension = extname(path);
    const base = sizeStemOf(posix.basename(path, extension));
    const key = base ? posix.join(dirname(path), base + extension) : path;

    groups.set(key, [...(groups.get(key) ?? []), path]);
  }

  return [...groups].map(([key, paths]) => {
    const name = paths.length > 1 ? key : (paths[0] ?? key);

    return { name: name.slice(0, name.length - extname(name).length), derived: paths.length > 1, paths };
  });
};
