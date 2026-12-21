const segmentOf = (segment: string) => encodeURIComponent(segment).replaceAll('%3A', ':');

const pathOf = (file: string) => {
  const encoded = file.split('/').map(segmentOf).join('/');

  return encoded.startsWith('/') ? encoded : `/${encoded}`;
};

/** The import URL of a design file: path encoded per segment, stamped with its newest change. */
export const moduleUrlOf = (file: string, at: number) => `/@fs${pathOf(file)}${at ? `?t=${at}` : ''}`;

/** The `/@fs` URL of a file inside the open project. */
export const fsUrlOf = (file: string) => `/@fs${pathOf(file)}`;
