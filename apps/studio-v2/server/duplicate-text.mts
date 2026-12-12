import { templatesOf } from './source-css.mts';

const VOID_TAGS = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'col']);
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gu;
const INTERPOLATION = /\{\{([^{}]+)\}\}/gu;

export type DuplicateText = { expression: string; markup: string; count: number };

type Node = { markup: string; own: string[]; children: Node[] };

const expressionsIn = (text: string) =>
  [...text.matchAll(INTERPOLATION)].map(([, expression = '']) => expression.replace(/\s+/gu, ' ').trim());

const treeOf = (template: string): Node => {
  const root: Node = { markup: '', own: [], children: [] };
  const stack = [root];
  let position = 0;

  const addText = (end: number) => {
    stack.at(-1)?.own.push(...expressionsIn(template.slice(position, end)));
  };

  for (const match of template.matchAll(TAG)) {
    const [whole, closing, rawTag = '', rawAttributes = '', selfClosing] = match;
    addText(match.index);
    position = match.index + whole.length;
    if (!rawTag) continue;

    const tag = rawTag.toLowerCase();

    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const classes = /\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/u.exec(rawAttributes);
    const className = (classes?.[1] ?? classes?.[2] ?? '').trim();
    const node: Node = {
      markup: className ? `<${tag} class="${className}">` : `<${tag}>`,
      own: [],
      children: [],
    };
    stack.at(-1)?.children.push(node);
    if (!VOID_TAGS.has(tag) && !selfClosing) stack.push(node);
  }

  addText(template.length);

  return root;
};

const countsOf = (node: Node): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const expression of node.own) counts.set(expression, (counts.get(expression) ?? 0) + 1);
  for (const child of node.children)
    for (const [expression, count] of countsOf(child)) counts.set(expression, (counts.get(expression) ?? 0) + count);

  return counts;
};

/** The values a template prints more than once inside one element, reported at the innermost element that holds both. */
export const duplicateTextOf = (source: string): DuplicateText[] => {
  const found: DuplicateText[] = [];

  const visit = (node: Node, isRoot: boolean) => {
    const childCounts = node.children.map(countsOf);

    if (!isRoot)
      for (const [expression, count] of countsOf(node)) {
        if (count > 1 && !childCounts.some((counts) => (counts.get(expression) ?? 0) > 1))
          found.push({ expression, markup: node.markup, count });
      }

    for (const child of node.children) visit(child, false);
  };

  for (const template of templatesOf(source)) visit(treeOf(template), true);

  return found;
};

/** The ready hints for a value shown twice in one element, such as a title on the poster and again below it. */
export const duplicateTextMessagesOf = (source: string): string[] =>
  duplicateTextOf(source).map(
    ({ expression, markup, count }) =>
      `{{ ${expression} }} is shown ${count} times inside ${markup}, for example a title on the poster and again below it. ` +
      `Show it once: keep the title art or the text, or give the second place a different content.`,
  );
