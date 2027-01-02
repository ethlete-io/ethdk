import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const products = new Map();
/** The files of a product that decide where a component stands and how wide; a page's rounds and the drawings are none of them. */
const PLACE_FILE =
  /^(?:(?:pages|elements|components)\/[^/]+\/[^/]+(?<!\.drawings)\.(?:html|css|ts|mjs)|foundations\/.+\.css|data\/.+\.json)$/u;

/** What the places of the components in the product `folder` depend on, as one hash: a place measured for another one is old. */
export const placeStandOf = (folder) => {
  const hash = createHash('sha256');
  const paths = readdirSync(folder, { recursive: true }).map((path) => path.replaceAll('\\', '/'));
  for (const path of paths.filter((one) => PLACE_FILE.test(one)).sort()) {
    const content = readFileSync(join(folder, path));
    hash.update(`${path}:${content.length}:`).update(content);
  }

  return hash.digest('hex').slice(0, 16);
};

/** The place `{ page, device, width, path, stand }` the own drawing of `component` in the product `folder` is made from, with the drawings last `drawn` from it, and the place `size` the drawings of the agent take their size from; undefined before one is measured. Held in memory only. */
export const drawingPlaceOf = (folder, component) => products.get(folder)?.get(component);

export const holdDrawingPlace = (folder, component, place, { isSizeOnly = false } = {}) => {
  const held = products.get(folder) ?? new Map();
  held.set(component, { ...held.get(component), [isSizeOnly ? 'size' : 'place']: place });
  products.set(folder, held);
};
