import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const STEPS = ['start', 'fragen', 'richtung', 'logo', 'farben', 'schrift', 'abstaende', 'icons', 'startseite'];

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isZoom = (value) =>
  isRecord(value) &&
  ['scale', 'tx', 'ty'].every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]));

export const zoomKeyOf = ({ productId, step, pageId }) =>
  typeof pageId === 'string' && pageId && pageId !== 'start'
    ? `${productId}:${step}:${pageId}`
    : `${productId}:${step}`;

async function readFileState(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));

    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** The remembered view of one project; whatever no longer exists among `productIds` is dropped. */
export async function readViewState(path, { project, productIds }) {
  const known = new Set(productIds);
  const stored = (await readFileState(path))[project];
  const saved = isRecord(stored) ? stored : {};
  const steps = {};
  for (const [productId, step] of Object.entries(isRecord(saved.steps) ? saved.steps : {})) {
    if (known.has(productId) && STEPS.includes(step)) steps[productId] = step;
  }
  const zooms = {};
  for (const [key, zoom] of Object.entries(isRecord(saved.zooms) ? saved.zooms : {})) {
    const [, productId, step] = key.match(/^(.*?):([a-z]+)(?::[^:]+)?$/) ?? [];
    if (known.has(productId) && STEPS.includes(step) && isZoom(zoom)) zooms[key] = zoom;
  }

  return { productId: known.has(saved.productId) ? saved.productId : null, steps, zooms };
}

/** Merges one change (`productId`, `step`, `zoom`) into the stored view of `project`. */
export async function writeViewState(path, { project, change }) {
  const file = await readFileState(path);
  const stored = isRecord(file[project]) ? file[project] : {};
  const next = {
    productId: typeof stored.productId === 'string' ? stored.productId : null,
    steps: isRecord(stored.steps) ? stored.steps : {},
    zooms: isRecord(stored.zooms) ? stored.zooms : {},
  };

  if ('productId' in change) next.productId = typeof change.productId === 'string' ? change.productId : null;
  if (typeof change.productId === 'string' && STEPS.includes(change.step)) {
    next.steps = { ...next.steps, [change.productId]: change.step };
  }
  if (typeof change.productId === 'string' && STEPS.includes(change.step) && isZoom(change.zoom)) {
    const { scale, tx, ty } = change.zoom;
    next.zooms = { ...next.zooms, [zoomKeyOf(change)]: { scale, tx, ty } };
  }

  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, `${JSON.stringify({ ...file, [project]: next }, null, 2)}\n`);
  await rename(`${path}.tmp`, path);
}
