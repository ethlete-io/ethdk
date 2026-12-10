const SCANNED = /\.(css|scss|sass|less|html|ts)$/;

const NAME = '--et-scrollable-start-fade';

const DECLARATION = /[ \t]*--et-scrollable-start-fade(?:-size)?[ \t]*:[^;}"'`\n]*(?:;[ \t]*(?:\r?\n)?|(?=[}"'`\n]))/g;

const READ = /var\(\s*--et-scrollable-start-fade(?:-size)?\s*(,|\))/g;

export const isScrollableStartFadeCandidate = (filePath: string) =>
  SCANNED.test(filePath) && !filePath.endsWith('.d.ts');

const closingParen = (content: string, from: number) => {
  let depth = 1;

  for (let i = from; i < content.length; i++) {
    if (content[i] === '(') depth++;
    if (content[i] === ')' && --depth === 0) return i;
  }

  return -1;
};

const replaceReads = (content: string) => {
  let result = '';
  let cursor = 0;

  for (const match of content.matchAll(READ)) {
    const start = match.index;
    if (start < cursor) continue;

    const afterName = start + match[0].length;

    if (match[1] === ')') {
      result += content.slice(cursor, start) + '0px';
      cursor = afterName;
      continue;
    }

    const end = closingParen(content, afterName);
    if (end === -1) continue;

    result += content.slice(cursor, start) + (content.slice(afterName, end).trim() || '0px');
    cursor = end + 1;
  }

  return result + content.slice(cursor);
};

/**
 * Returns the content with every read of `--et-scrollable-start-fade(-size)` replaced by its fallback (`0px` without
 * one) and every declaration of them removed, or `null` when it holds none.
 */
export const removeScrollableStartFade = (content: string): string | null => {
  if (!content.includes(NAME)) return null;

  const next = replaceReads(content).replace(DECLARATION, '');

  return next === content ? null : next;
};
