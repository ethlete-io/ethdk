import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, extname, join } from 'node:path';
import { IMAGES_DIR, IMAGES_FILE, imageFaultOf, imageFileOf, imageRecordOf } from './images.mjs';

export const PASTED_DIR = 'start/pictures';

const DESIGN_DIRS = ['pages', 'elements', 'components', 'data'];
const DESIGN_FILE = /\.(?:html|css|ts|json)$/u;

const recordOf = (folder) => {
  try {
    return imageRecordOf(readFileSync(join(folder, IMAGES_FILE), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
};

const designTextsOf = async (folder) => {
  const texts = [];
  for (const dir of DESIGN_DIRS) {
    const entries = await readdir(join(folder, dir), { recursive: true, withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.isFile() || !DESIGN_FILE.test(entry.name)) continue;
      texts.push(await readFile(join(entry.parentPath, entry.name), 'utf8').catch(() => ''));
    }
  }

  return texts;
};

const copyWhole = async (from, to) => {
  const part = `${to}.${randomUUID()}.part`;
  try {
    await copyFile(from, part);
    await rename(part, to);
  } finally {
    await rm(part, { force: true });
  }
};

/** Makes each picture kept with the chat of the product `folder` one of the product, under its own name, once a page, a part or a data set names it. */
export async function takeUsedPasted(folder) {
  const kept = await readdir(join(folder, PASTED_DIR)).catch(() => []);
  if (!kept.length) return;
  let known;
  try {
    known = recordOf(folder);
  } catch {
    return;
  }
  const open = kept
    .filter((name) => imageFaultOf(name, 1) === null)
    .map((name) => ({ name, id: basename(name, extname(name)) }))
    .filter(({ id }) => !Object.hasOwn(known, id));
  if (!open.length) return;
  const texts = await designTextsOf(folder);
  const used = open.filter(({ id }) => texts.some((text) => text.includes(id)));
  if (!used.length) return;

  await mkdir(join(folder, 'assets', IMAGES_DIR), { recursive: true });
  for (const { id, name } of used) {
    await copyWhole(join(folder, PASTED_DIR, name), join(folder, 'assets', imageFileOf(id, name)));
  }
  // An await between this read and the write would drop a picture stored in between.
  const record = recordOf(folder);
  for (const { id, name } of used) record[id] ??= { file: imageFileOf(id, name) };
  const path = join(folder, IMAGES_FILE);
  const part = `${path}.${randomUUID()}.part`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(part, `${JSON.stringify({ images: record }, null, 2)}\n`);
  renameSync(part, path);
}
