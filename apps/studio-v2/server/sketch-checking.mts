import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mergedDirectionOf, readJson, sketchDirOf, type SketchJson } from './sketch-actions.mts';
import { sketchUsersOf } from './sketch-users.mts';

/** The folder that keeps the merging direction of a checking sketch as it was when its base changed. */
export const beforeFolderOf = (direction: string) => `${direction}.before`;

const keepBefore = (sketchDir: string, direction: string | undefined) => {
  if (!direction || !existsSync(join(sketchDir, direction))) return;

  const before = join(sketchDir, beforeFolderOf(direction));
  rmSync(before, { recursive: true, force: true });
  cpSync(join(sketchDir, direction), before, { recursive: true });
};

/**
 * Sets every ready open sketch of `product` that uses merged `mergedPart`, directly or through other merged parts,
 * to status 'checking', records the part in `checkingFor` and keeps a copy of its merging direction as the before of
 * the adaptation. Returns the ids of the sketches it changed.
 */
export const markUsersChecking = (
  designRoot: string,
  product: string,
  mergedPart: string,
  write: (file: string, content: string) => void = writeFileSync,
) =>
  sketchUsersOf(designRoot, product, mergedPart).flatMap(({ sketch }) => {
    const sketchDir = sketchDirOf(designRoot, product, sketch);
    const file = join(sketchDir, 'sketch.json');
    const json = readJson<SketchJson>(file);

    if (json.status !== 'ready') return [];

    keepBefore(sketchDir, mergedDirectionOf(sketchDir, json) ?? undefined);

    write(
      file,
      JSON.stringify(
        {
          ...json,
          recheck: undefined,
          status: 'checking',
          checkingFor: { part: mergedPart, at: new Date().toISOString() },
        },
        null,
        2,
      ) + '\n',
    );

    return [sketch];
  });
