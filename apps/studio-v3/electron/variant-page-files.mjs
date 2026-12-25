import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withoutDataMembers } from './data-loops.mjs';
import { relocatedSourceOf } from './free-adopt-imports.mjs';
import { memberNamesOf } from './further-class.mjs';
import { classReadsOf } from './further-page.mjs';
import { ownFilesOf, pageFilesOf, START_PAGE_ID } from './page.mjs';

const readText = (path) => readFile(path, 'utf8').catch(() => null);
const readJson = (path) =>
  readText(path).then((text) => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  });

const membersOf = (source) => memberNamesOf(withoutDataMembers(source));
const hasOwnClass = (source) => source !== null && (/\bextends\b/u.test(source) || membersOf(source).size > 0);

const isReadBy = (source, html, file) => {
  try {
    const members = membersOf(source);

    return [...classReadsOf(html, file)].some((name) => members.has(name));
  } catch {
    return false;
  }
};

const isDrawnAfterCut = async (folder, pageId, round) => {
  const page = await readJson(join(folder, pageFilesOf(pageId).page));
  if (page?.free !== true || page.split !== true) return false;
  if (pageId !== START_PAGE_ID) return round > (page.round ?? 0);

  return round > ((await readJson(join(folder, 'start', 'adopted.json')))?.startseite ?? 0);
};

/**
 * The css and the class source the variant `id` (`html`) in round `round` of page `pageId` is drawn and picked with: its own files, and in a round
 * after the page was cut (`isCut`) the page's css where it has none, and the page's class where it has none and its markup reads a member of it.
 * `isPageCss` and `isPageClass` say what is the page's. Writes nothing.
 */
export const variantFilesOf = async (folder, { pageId, round, id, html }) => {
  const dir = join(folder, pageFilesOf(pageId).dir);
  const roundDir = join(dir, `layouts-round-${round}`);
  const [css, source, isCut] = await Promise.all([
    readText(join(roundDir, `${id}.css`)),
    readText(join(roundDir, `${id}.component.ts`)),
    isDrawnAfterCut(folder, pageId, round),
  ]);
  const own = { css: css ?? '', source, isCut, isPageCss: false, isPageClass: false };
  if (!isCut || !html?.trim()) return own;
  const files = ownFilesOf(pageId);
  const [pageCss, pageSource] = await Promise.all(
    [files.css, files.source].map((path) => readText(join(folder, path))),
  );
  const isPageCss = css === null && Boolean(pageCss);
  const isPageClass = !hasOwnClass(source) && pageSource !== null && isReadBy(pageSource, html, `${id}.html`);
  if (isPageCss) own.css = pageCss;
  if (isPageClass)
    own.source = (await relocatedSourceOf({ source: pageSource, fromDir: dir, toDir: roundDir, roundDir })).source;

  return { ...own, isPageCss, isPageClass };
};
