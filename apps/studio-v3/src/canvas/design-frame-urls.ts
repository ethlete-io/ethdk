const segmentOf = (segment: string) => encodeURIComponent(segment).replaceAll('%3A', ':');

const pathOf = (file: string) => {
  const encoded = file.split('/').map(segmentOf).join('/');

  return encoded.startsWith('/') ? encoded : `/${encoded}`;
};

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
