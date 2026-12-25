import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bausteineIn } from './bausteine.mjs';
import { onceByContent } from './by-content.mjs';
import { writeIfUnchanged } from './design-component.mjs';
import { checkContentOf, furtherPageFilesOf } from './further-page.mjs';
import { pageFilesOf, START_PAGE_ID } from './page.mjs';

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

const isReplacedPage = (folder, id) => {
  try {
    return JSON.parse(textOf(join(folder, pageFilesOf(id).page))).replaced === true;
  } catch {
    return false;
  }
};

const framedOnce = onceByContent(furtherPageFilesOf);
/** @param {{ bausteine: { attribute: string; className: string; isReplaced: boolean }[] }} input */
const framedOf = ({ bausteine, ...input }) => ({
  ...framedOnce({
    ...input,
    bausteine: bausteine.map(({ attribute, className, isReplaced }) => ({ attribute, className, isReplaced })),
  }),
});

/** The page files `{ html, css, source }` of the further page `id`: its `content.*` in the frame of the start page `start` (`{ html, css }`). Writes nothing. */
export function generatedPageOf(folder, id, start) {
  const dir = join(folder, pageFilesOf(id).dir);
  const html = textOf(join(dir, 'content.html'));
  if (!html?.trim()) throw new Error('content.html fehlt oder ist leer');

  return framedOf({
    start: { ...start, source: textOf(join(folder, pageFilesOf(START_PAGE_ID).dir, 'page.component.ts')) },
    content: {
      html,
      css: textOf(join(dir, 'content.css')) ?? '',
      source: textOf(join(dir, 'content.component.ts')),
    },
    bausteine: bausteineIn(folder, basename(folder)),
    isReplaced: isReplacedPage(folder, id),
  });
}

export const writeGenerated = (dir, base, { html = null, css }) => {
  for (const [name, text] of [
    [`${base}.html`, html],
    [`${base}.css`, css],
  ]) {
    if (text === null) continue;
    const file = join(dir, name);
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${name} ist ein Symlink`);
    const known = textOf(file);
    if (known !== text) writeIfUnchanged(file, known, text);
  }
};

/** Writes the generated `page.html` and `page.css` of the further page `id` where their text changed. */
export const writeGeneratedPage = (folder, id, files) =>
  writeGenerated(join(folder, pageFilesOf(id).dir), 'page', files);

const START_IMPORT = /(\b(?:from|import)\s*\(?\s*['"])(\.{1,2})\//gu;

const framedVariantOf = (id, { start, content, bausteine }) => {
  checkContentOf({ start, content, id });
  const fromRound = start.source?.replace(
    START_IMPORT,
    (_, head, dots) => `${head}../../${dots === '.' ? 'start/' : ''}`,
  );
  try {
    return framedOf({
      start: { ...start, source: fromRound ?? null },
      content,
      bausteine,
      isReplaced: true,
    });
  } catch (error) {
    throw new Error(error.message.replace(/\bcontent\.(html|component\.ts)/gu, `${id}.$1`), { cause: error });
  }
};

/**
 * The variant `id` (`html`, `css` and the class `variantSource`) of a round for a further page, `roundDir` in the product
 * `folder`, inside the frame of the start page `start`: writes `<id>.page.html` and `<id>.page.css` and returns
 * `{ html, css, source }` of that whole page. Throws where the variant cannot stand there.
 */
export function writeFramedVariant(folder, { roundDir, id, html, css, source: variantSource, start }) {
  const dir = join(folder, roundDir);
  const content = { html, css, source: variantSource };
  const source = textOf(join(folder, pageFilesOf(START_PAGE_ID).dir, 'page.component.ts'));
  const input = { start: { ...start, source }, content, bausteine: bausteineIn(folder, basename(folder)) };
  const framed = framedVariantOf(id, input);
  writeGenerated(dir, `${id}.page`, framed);

  return framed;
}
