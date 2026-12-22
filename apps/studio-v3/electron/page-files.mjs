import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { componentsIn, composedFilesOf, elementsIn } from './composed-page.mjs';

const readText = (path) => readFile(path, 'utf8').catch(() => null);

/** The folder of a product's elements, one `<id>/` per element. */
export const ELEMENTS_DIR = 'elements';

/** The folder of a product's components, one `<id>/` per component. */
export const COMPONENTS_DIR = 'components';

/** The html and css a page folder's start page renders, with the `pageText` of `page.json` they belong to: a composed page's elements put back together, else its own `page.html` and `page.css`. `html` is null while the page has no markup. */
export async function startPageFilesIn(folder, files) {
  const pagePath = join(folder, files.page);
  for (let attempt = 0; attempt < 5; attempt++) {
    const stamp = await pageStampOf(pagePath);
    const pageText = await readText(pagePath);
    const read = await startPageFilesOf(folder, files, pageText);
    if ((await readText(pagePath)) === pageText && (await pageStampOf(pagePath)) === stamp) {
      return { ...read, pageText };
    }
  }
  throw new Error('Start page metadata kept changing during the read');
}

const pageStampOf = async (path) => {
  const info = await stat(path, { bigint: true }).catch(() => null);

  return info === null ? null : `${info.dev}:${info.ino}:${info.ctimeNs}`;
};

const jsonOf = (text) => {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

async function startPageFilesOf(folder, files, pageText) {
  const data = jsonOf(pageText);
  const html = await readText(join(folder, files.html));
  const css = (await readText(join(folder, files.css))) ?? '';
  if (data?.composed !== true || html === null) return { html, css };
  if (data.pending === true) {
    return {
      html: await readText(join(folder, files.dir, 'free.html')),
      css: (await readText(join(folder, files.dir, 'free.css'))) ?? '',
    };
  }

  return composedFilesOf({
    shell: html,
    css,
    order: Array.isArray(data.order) ? data.order : [],
    elements: await elementsIn(join(folder, ELEMENTS_DIR)),
    components: await componentsIn(join(folder, COMPONENTS_DIR)),
  });
}
