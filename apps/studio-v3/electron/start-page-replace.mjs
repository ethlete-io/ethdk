import { mkdir, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { pageFilesOf, START_PAGE_ID } from './page.mjs';
import { readJson, readText } from './product-state.mjs';

const { dir: DIR, page, html, css } = pageFilesOf(START_PAGE_ID);
const PAGE_FILES = [page, html, css, join(DIR, 'page.component.ts')];
const JOURNAL = join(DIR, 'replacing.json');

/** The folder that keeps the files of the start page the last pick replaced. */
export const PREVIOUS_PAGE_DIR = join(DIR, 'previous');

const writeAll = async (entries) => {
  for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
  await writeAllAtomic(entries);
};

/** Finishes a start page replacement Studio stopped in the middle of; call it under `serialized(folder)`. */
export async function finishStartPageReplace(folder) {
  const journal = await readJson(join(folder, JOURNAL));
  if (!journal) return;
  await writeAll(Object.entries(journal.next).map(([path, text]) => [join(folder, path), text]));
  for (const path of PAGE_FILES) {
    if (!(path in journal.next)) await rm(join(folder, path), { force: true });
  }
  await rm(join(folder, PREVIOUS_PAGE_DIR), { recursive: true, force: true });
  await writeAll(
    Object.entries(journal.previous).map(([path, text]) => [
      join(folder, PREVIOUS_PAGE_DIR, relative(DIR, path)),
      text,
    ]),
  );
  await rm(join(folder, JOURNAL), { force: true });
}

/** Replaces the start page by `entries` (`[absolute path, text]`) and keeps the files it had in `PREVIOUS_PAGE_DIR`; call it under `serialized(folder)`. */
export async function replaceStartPage(folder, entries) {
  const next = Object.fromEntries(entries.map(([path, text]) => [relative(folder, path), text]));
  const previous = {};
  for (const path of new Set([...PAGE_FILES, ...Object.keys(next)])) {
    const text = relative(DIR, path).startsWith('..') ? null : await readText(join(folder, path));
    if (text !== null) previous[path] = text;
  }
  // The journal is the commit point: before it the old page stands whole, after it `finishStartPageReplace` completes the new one.
  await writeAtomic(join(folder, JOURNAL), JSON.stringify({ next, previous }));
  await finishStartPageReplace(folder);
}
