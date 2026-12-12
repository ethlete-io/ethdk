type Separator = ';' | '&&' | '||' | '|' | '&' | '\n';
type Segment = { words: string[]; after: Separator | null };

const REFUSAL_FIX = 'Use an absolute path and chain with && (cd /abs/dir && rm ...), never cd x; rm ...';

function splitSegments(command: string): Segment[] {
  const segments: Segment[] = [];
  let words: string[] = [];
  let word = '';
  let hasWord = false;
  let quote: '"' | "'" | null = null;

  const endWord = () => {
    if (hasWord) words.push(word);
    word = '';
    hasWord = false;
  };
  const endSegment = (after: Separator) => {
    endWord();
    segments.push({ words, after });
    words = [];
  };

  for (let i = 0; i < command.length; i++) {
    const char = command[i];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && i + 1 < command.length) word += command[++i];
      else word += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      hasWord = true;
    } else if (char === '\\' && i + 1 < command.length) {
      word += command[++i];
      hasWord = true;
    } else if (char === ' ' || char === '\t') {
      endWord();
    } else if (char === '\n') {
      endSegment('\n');
    } else if (char === ';') {
      endSegment(';');
    } else if (char === '&' || char === '|') {
      if (command[i + 1] === char) {
        i++;
        endSegment(char === '&' ? '&&' : '||');
      } else {
        endSegment(char);
      }
    } else {
      word += char;
      hasWord = true;
    }
  }
  endWord();
  if (words.length) segments.push({ words, after: null });
  return segments.filter((segment) => segment.words.length > 0);
}

const isDynamic = (word: string) => /[$`]/.test(word);
const isRelative = (word: string) => !word.startsWith('/') && !word.startsWith('~') && !isDynamic(word);
const isGitDir = (word: string) => /(^|\/)\.git$/.test(word.replace(/\/+$/, ''));

function rmOf(words: string[]) {
  if (words[0]?.split('/').pop() !== 'rm') return null;
  const flags: string[] = [];
  const targets: string[] = [];
  let isEnd = false;
  for (const word of words.slice(1)) {
    if (!isEnd && word === '--') isEnd = true;
    else if (!isEnd && word.startsWith('-') && word.length > 1) flags.push(word);
    else targets.push(word);
  }
  const isRecursive = flags.some((flag) =>
    flag.startsWith('--') ? flag === '--recursive' : /[rR]/.test(flag.slice(1)),
  );
  return { isRecursive, targets };
}

/** The reason to refuse a Bash command, or `undefined` when it passes. */
export function refusalOf(command: string): string | undefined {
  let isCdUnsafe = false;
  for (const { words, after } of splitSegments(command)) {
    if (words[0] === 'cd' && after !== '&&') isCdUnsafe = true;
    const rm = rmOf(words);
    if (!rm) continue;
    if (rm.targets.some(isGitDir)) return `rm of a .git directory is refused. ${REFUSAL_FIX}`;
    if (isCdUnsafe && rm.isRecursive && rm.targets.some(isRelative)) {
      return `rm -r with a relative path after a cd that is not chained with &&: if the cd fails, it deletes in the wrong folder. ${REFUSAL_FIX}`;
    }
  }
  return undefined;
}
