import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const readText = (path) => readFile(path, 'utf8').catch(() => null);

/** The css of the drawing `id` in `dir`: a drawing styled by utilities alone has no css file. */
export const drawnCssOf = async (dir, id) => (await readText(join(dir, `${id}.css`))) ?? '';

/** The folder of a product's elements, one `<id>/` per element. */
export const ELEMENTS_DIR = 'elements';

/** The folder of a product's components, one `<id>/` per component. */
export const COMPONENTS_DIR = 'components';

/** The html and css a page folder's start page renders, with the `pageText` of `page.json` they belong to: its `page.html` and `page.css`. `html` is null while the page has no markup. */
export async function startPageFilesIn(folder, files) {
  const pagePath = join(folder, files.page);
  for (let attempt = 0; attempt < 5; attempt++) {
    const stamp = await pageStampOf(pagePath);
    const pageText = await readText(pagePath);
    const html = await readText(join(folder, files.html));
    const css = (await readText(join(folder, files.css))) ?? '';
    if ((await readText(pagePath)) === pageText && (await pageStampOf(pagePath)) === stamp) {
      return { html, css, pageText };
    }
  }
  throw new Error('Start page metadata kept changing during the read');
}

const pageStampOf = async (path) => {
  const info = await stat(path, { bigint: true }).catch(() => null);

  return info === null ? null : `${info.dev}:${info.ino}:${info.ctimeNs}`;
};

export const SDK_DRAWINGS_DIR = 'sdk-drawings';

/** True for a file (`path` in its product) Studio writes as a drawing: of an SDK part, or of a component or a section, from its `<id>.drawings.html` or from its place on a page with a stylesheet of its own. */
export const isGeneratedDrawing = (path) =>
  path.startsWith(`${SDK_DRAWINGS_DIR}/`) ||
  /^(?:elements|components)\/([^/]+)\/drawings\/(?:([a-z0-9-]+)\/\2\.(?:html|component\.ts)|(\1|[a-z0-9-]+-(?:level|use|use-inputs)-\d+)\/\3\.css)$/u.test(
    path,
  );
