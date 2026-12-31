import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { IMAGES_DIR, imageFaultOf } from './images.mjs';
import { layoutRoundNumberOf, pageFilesOf, START_PAGE_ID } from './page.mjs';

const OFFERED = /^layouts-round-\d+\/[^/.]+\.json$/u;

export const pictureQuestionAvailable = async (set, folder, items, answers) => {
  const pageId = set.picturesFor;
  if (!pageId) return true;
  if (
    Object.hasOwn(answers ?? {}, set.questions[0].id) ||
    items.some((item) => item.kind === 'questions' && item.set.picturesFor === pageId)
  ) {
    return false;
  }
  const { dir, page } = pageFilesOf(pageId);
  if (existsSync(join(folder, page))) return false;
  const paths = await readdir(join(folder, dir), { recursive: true }).catch(() => []);
  const isSetAside = paths.some((path) => path.endsWith('.undrawn.json')) && !paths.some((path) => OFFERED.test(path));
  if (!isSetAside && paths.some((path) => layoutRoundNumberOf(path) !== null)) return false;
  if (pageId !== START_PAGE_ID) return true;

  const files = await readdir(join(folder, 'assets', IMAGES_DIR), { recursive: true, withFileTypes: true }).catch(
    () => [],
  );
  return !files.some(
    (file) =>
      (file.isFile() || file.isSymbolicLink()) &&
      (imageFaultOf(file.name, 1) === null || file.name.toLowerCase().endsWith('.svg')),
  );
};
