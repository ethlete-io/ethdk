import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { ownFilesOf, pageFilesOf, pageIdsOf, START_PAGE_ID } from './page.mjs';
import { pageFolderNamesOf } from './product-state.mjs';

const PART = new RegExp(`^(?:${ELEMENTS_DIR}|${COMPONENTS_DIR})/[^/]+(?=/)`, 'u');
/** Studio notes there that the person asked for a component: no change of what a page shows. */
const NOTES = new RegExp(`^${COMPONENTS_DIR}/[^/]+/changes\\.json$`, 'u');

/** Per page of `ids` the folders of the parts it places, directly or through another part. */
const partsOnPages = async (folder, ids) => {
  const { bausteineIn, elementsIn } = await import('./bausteine.mjs');
  const bausteine = bausteineIn(folder, basename(folder));
  const placedIn = (file) => {
    if (!existsSync(file)) return [];
    const names = new Set(
      elementsIn(readFileSync(file, 'utf8')).flatMap(({ attributes, inputs }) =>
        [...attributes, ...inputs].map(({ name }) => name),
      ),
    );

    return bausteine.filter(({ attribute }) => names.has(attribute));
  };
  const nested = new Map();
  const nestedIn = (baustein) => {
    if (!nested.has(baustein)) nested.set(baustein, placedIn(join(baustein.dir, `${baustein.id}.html`)));

    return nested.get(baustein);
  };

  return new Map(
    ids.map((id) => {
      // The own file of a further page lacks the shared frame, and its generated page may not be written yet.
      const files = new Set([ownFilesOf(id).html, pageFilesOf(id).html]);
      const placed = new Set([...files].flatMap((file) => placedIn(join(folder, file))));
      // A Set also visits what is added while it is walked.
      for (const baustein of placed) for (const child of nestedIn(baustein)) placed.add(child);

      return [id, new Set([...placed].map(({ path }) => PART.exec(path)[0]))];
    }),
  );
};

/** The page of the product `folder` to show after a step that `changed` these paths: `shown` when the step concerns it or no page, else the `page` of the state when concerned, else the first one concerned. */
export const pageAfterStep = async (folder, { changed, shown, page }) => {
  const ids = pageIdsOf(await pageFolderNamesOf(folder));
  const paths = changed.filter((path) => !NOTES.test(path));
  const parts = [...new Set(paths.flatMap((path) => PART.exec(path)?.[0] ?? []))];
  const placed = parts.length ? await partsOnPages(folder, ids) : new Map();
  const usersOf = (part) => ids.filter((id) => placed.get(id).has(part));
  const isWritten = (id) => paths.some((path) => path.startsWith(`${pageFilesOf(id).dir}/`));
  const own = parts.map(usersOf).filter((users) => users.length === 1);
  const concerned = ids.filter((id) => isWritten(id) || own.some(([user]) => user === id));
  const isShownConcerned = concerned.includes(shown) || parts.some((part) => usersOf(part).includes(shown));
  if (ids.includes(shown) && (isShownConcerned || !concerned.length)) return shown;

  return concerned.includes(page) ? page : (concerned[0] ?? START_PAGE_ID);
};
