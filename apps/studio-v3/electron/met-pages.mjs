import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isPageId,
  layoutRoundNumberOf,
  openWishesOf,
  pageFilesOf,
  roundFileIdOf,
  START_PAGE_ID,
  wishTextsOf,
} from './page.mjs';

const namesIn = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

const meetsIn = (file) => {
  try {
    return wishTextsOf(JSON.parse(readFileSync(file, 'utf8'))?.meets);
  } catch {
    return [];
  }
};

const metIn = (brief) => {
  const open = new Set(openWishesOf(brief));
  const wishes = Array.isArray(brief?.wishes) ? brief.wishes : [];

  return new Set(wishTextsOf(wishes.map((wish) => wish?.text)).filter((text) => !open.has(text)));
};

/**
 * The folders of the pages in `folder` nobody picked where every variant names at least one wish and only wishes that are met in
 * the brief `after`, at least one of them not yet in `before`. A page for which `stays({ pageId, rounds })` holds, `rounds` being the folders of its rounds, is left out.
 */
export const metPagesOf = (folder, { before, after, stays = () => false }) => {
  const met = metIn(after);
  const openBefore = new Set(openWishesOf(before));
  const isNew = (wish) => met.has(wish) && openBefore.has(wish);
  if (![...met].some(isNew)) return [];

  return namesIn(join(folder, 'pages')).flatMap((pageId) => {
    if (!isPageId(pageId) || pageId === START_PAGE_ID) return [];
    const { dir, page } = pageFilesOf(pageId);
    if (existsSync(join(folder, page))) return [];
    const rounds = namesIn(join(folder, dir))
      .filter((name) => layoutRoundNumberOf(name) !== null)
      .map((name) => `${dir}/${name}`);
    const variants = rounds.flatMap((round) =>
      namesIn(join(folder, round))
        .filter(roundFileIdOf)
        .map((name) => meetsIn(join(folder, round, name))),
    );
    const isMet =
      variants.flat().some(isNew) &&
      variants.every((wishes) => wishes.length > 0 && wishes.every((wish) => met.has(wish)));

    return isMet && !stays({ pageId, rounds }) ? [dir] : [];
  });
};
