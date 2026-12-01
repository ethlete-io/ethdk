const SCANNED = /\.(css|scss|sass|less|html|ts)$/;

const DECLARATION = /[ \t]*--et-scrollable-buttons-end-space[ \t]*:[^;}"'`\n]*(?:;[ \t]*(?:\r?\n)?|(?=[}"'`\n]))/g;

export const isScrollableEndSpaceCandidate = (filePath: string) =>
  SCANNED.test(filePath) && !filePath.endsWith('.d.ts');

/** Returns the content without any `--et-scrollable-buttons-end-space` declaration, or `null` when it holds none. */
export const removeScrollableEndSpace = (content: string): string | null => {
  if (!content.includes('--et-scrollable-buttons-end-space')) return null;

  const next = content.replace(DECLARATION, '');

  return next === content ? null : next;
};
