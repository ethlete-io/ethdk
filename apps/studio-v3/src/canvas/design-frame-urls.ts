const segmentOf = (segment: string) => encodeURIComponent(segment).replaceAll('%3A', ':');

const pathOf = (file: string) => {
  const encoded = file.split('/').map(segmentOf).join('/');

  return encoded.startsWith('/') ? encoded : `/${encoded}`;
};

const decodedRunOf = (run: string) => {
  try {
    return decodeURIComponent(run);
  } catch {
    return run;
  }
};

export const decodedUrlsOf = (text: string) => text.replace(/(?:%[\da-f]{2})+/giu, decodedRunOf);

/** The import URL of a design file: path encoded per segment, stamped with its newest change. */
export const moduleUrlOf = (file: string, at: number) => `/@fs${pathOf(file)}${at ? `?t=${at}` : ''}`;

/** The `/@fs` URL of a file inside the open project. */
export const fsUrlOf = (file: string) => `/@fs${pathOf(file)}`;

export const isDesignFrameFile = (file: string, changed: string) => {
  if (file === changed) return true;
  const component = file.slice(0, -'.ts'.length);
  const variant = component.slice(0, -'.component'.length);

  return [`${component}.html`, `${component}.css`, `${variant}.html`, `${variant}.css`].includes(changed);
};

const DESIGN_FS_URL = /\/@fs\/(?:[^?#]*\/)?\.ethlete\/design\/[^/?#]+\/([^?#]+)[^#]*(#.*)?$/u;

/** The product-relative path of a design file's `/@fs` URL (also as an absolute URL), as the design source wrote it; any other ref unchanged. */
export const designRefOf = (ref: string) => {
  const match = DESIGN_FS_URL.exec(ref);
  if (!match) return ref;
  const path = (match[1] ?? '').split('/').map(decodeURIComponent).join('/');

  return `${path}${match[2] ?? ''}`;
};

const PRODUCT_DIR = /^.*\/\.ethlete\/design\/[^/]+\//u;
const BAUSTEIN_ATTRIBUTE = /^studio-(element|component)-(.+)$/u;
const DRAWING_LEVEL_ATTRIBUTE = /^studio-((.+)-level-\d+)$/u;

/** The folder of the Baustein, or of the level of a component's own drawing, that `attribute` places on a page of `file`'s product; null for any other attribute. */
export const bausteinFolderOf = (file: string, attribute: string) => {
  const product = PRODUCT_DIR.exec(file)?.[0];
  const [, kind, id] = BAUSTEIN_ATTRIBUTE.exec(attribute) ?? [];
  if (!product) return null;
  if (kind && id) return `${product}${kind}s/${id}/`;
  const [, level, component] = DRAWING_LEVEL_ATTRIBUTE.exec(attribute) ?? [];

  return level && component ? `${product}components/${component}/drawings/${level}/` : null;
};

/** The product-relative file of the Baustein that threw `stack`; null when the page's own code is nearer to the throw. */
export const bausteinFileOf = (stack: string, folders: { page: string; bausteine: readonly string[] }) => {
  const product = PRODUCT_DIR.exec(folders.page)?.[0];
  if (!product) return null;
  const [nearest] = [folders.page, ...folders.bausteine]
    .map((folder) => ({ folder, at: stack.indexOf(folder) }))
    .filter(({ at }) => at !== -1)
    .sort((a, b) => a.at - b.at);
  if (!nearest || nearest.folder === folders.page) return null;

  return /^[^?:)\s]+/u.exec(stack.slice(nearest.at + product.length))?.[0] ?? null;
};

/** The folder of `file`, with its last slash. */
export const folderOf = (file: string) => file.slice(0, file.lastIndexOf('/') + 1);
