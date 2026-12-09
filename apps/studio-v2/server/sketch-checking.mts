import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, sketchDirOf, type SketchJson } from './sketch-actions.mts';
import { sketchUsersOf } from './sketch-users.mts';

/**
 * Sets every ready open sketch of `product` that uses merged `mergedPart`, directly or through other merged parts,
 * to status 'checking'. Returns the ids of the sketches it changed.
 */
export const markUsersChecking = (
  designRoot: string,
  product: string,
  mergedPart: string,
  write: (file: string, content: string) => void = writeFileSync,
) =>
  sketchUsersOf(designRoot, product, mergedPart).flatMap(({ sketch }) => {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    const json = readJson<SketchJson>(file);

    if (json.status !== 'ready') return [];

    write(file, JSON.stringify({ ...json, status: 'checking' }, null, 2) + '\n');

    return [sketch];
  });
