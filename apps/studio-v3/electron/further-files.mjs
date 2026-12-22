import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { bausteineIn } from './bausteine.mjs';
import { writeIfUnchanged } from './design-component.mjs';
import { furtherPageFilesOf } from './further-page.mjs';
import { pageFilesOf, START_PAGE_ID } from './page.mjs';

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** The page files `{ html, css, source }` of the further page `id`: its `content.*` in the frame of the start page `start` (`{ html, css }`). Writes nothing. */
export function generatedPageOf(folder, id, start) {
  const dir = join(folder, pageFilesOf(id).dir);
  const html = textOf(join(dir, 'content.html'));
  if (!html?.trim()) throw new Error('content.html fehlt oder ist leer');

  return furtherPageFilesOf({
    start: { ...start, source: textOf(join(folder, pageFilesOf(START_PAGE_ID).dir, 'page.component.ts')) },
    content: {
      html,
      css: textOf(join(dir, 'content.css')) ?? '',
      source: textOf(join(dir, 'content.component.ts')),
    },
    bausteine: bausteineIn(folder, basename(folder)),
  });
}

/** Writes the generated `page.html` and `page.css` of the further page `id` where their text changed. */
export function writeGeneratedPage(folder, id, { html, css }) {
  const dir = join(folder, pageFilesOf(id).dir);
  for (const [name, text] of [
    ['page.html', html],
    ['page.css', css],
  ]) {
    const file = join(dir, name);
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${name} ist ein Symlink`);
    const known = textOf(file);
    if (known !== text) writeIfUnchanged(file, known, text);
  }
}
