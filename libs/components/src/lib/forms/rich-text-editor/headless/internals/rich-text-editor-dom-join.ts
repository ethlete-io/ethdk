import { RichTextEditorDomCore } from './rich-text-editor-dom-core';

/** A run of inline content; a list item with a nested list holds one of its own and one per nested item. */
type Line = { parent: HTMLElement; nodes: ChildNode[] };

const LINE_BLOCK =
  /^(?:P|DIV|H[1-6]|UL|OL|LI|DL|DT|DD|BLOCKQUOTE|PRE|TABLE|CAPTION|COLGROUP|THEAD|TBODY|TFOOT|TR|TH|TD|FIGURE|FIGCAPTION|HR|SECTION|ARTICLE)$/;
const LINELESS_BLOCK = /^(?:UL|OL|DL|TABLE|COLGROUP|THEAD|TBODY|TFOOT|TR)$/;
const LIST = /^(?:UL|OL)$/;
const ATOM_SELECTOR = 'img, [contenteditable="false"]';

const isBlock = (node: Node): node is HTMLElement => node instanceof HTMLElement && LINE_BLOCK.test(node.tagName);

const isBlankText = (node: Node) => !/[^ \t\r\n\u200b]/.test(node.textContent ?? '');

const isAtom = (node: Node): node is HTMLElement => node instanceof HTMLElement && node.matches(ATOM_SELECTOR);

const holdsAtom = (node: Node): boolean => isAtom(node) || [...node.childNodes].some(holdsAtom);

const isBlank = (node: Node) => isBlankText(node) && !holdsAtom(node);

const holdsBreak = (node: Node): boolean => node.nodeName === 'BR' || [...node.childNodes].some(holdsBreak);

const textWithBreaks = (node: Node): string => {
  if (node.nodeName === 'BR') return '\n';

  return node instanceof Text ? node.data : [...node.childNodes].map(textWithBreaks).join('');
};

const collectLines = (container: HTMLElement): Line[] => {
  const lines: Line[] = [];
  let run: ChildNode[] = [];

  const flush = () => {
    if (run.some((node) => !isBlank(node) || holdsBreak(node))) lines.push({ parent: container, nodes: run });
    run = [];
  };

  for (const child of container.childNodes) {
    if (isBlock(child)) {
      flush();
      lines.push(...collectLines(child));
    } else {
      run.push(child);
    }
  }

  const hasBlocks = [...container.childNodes].some(isBlock);

  if (hasBlocks) flush();
  else if (!LINELESS_BLOCK.test(container.tagName)) lines.push({ parent: container, nodes: run });

  return lines.map((line) => {
    const [only] = line.nodes;
    const isCode = line.parent.tagName === 'PRE' && line.nodes.length === 1 && only?.nodeName === 'CODE';

    return isCode ? { parent: only as HTMLElement, nodes: [...only.childNodes] } : line;
  });
};

const edgeText = (nodes: ChildNode[], edge: 'firstChild' | 'lastChild'): Text | null => {
  let node: ChildNode | null | undefined = edge === 'firstChild' ? nodes[0] : nodes.at(-1);

  while (node && !isAtom(node) && node[edge]) node = node[edge];

  return node instanceof Text ? node : null;
};

/**
 * Joins blocks in place of the browser: Firefox drops everything after the first inline element of
 * the joined block (seen in Firefox 153).
 */
export const createRichTextEditorDomJoin = (core: RichTextEditorDomCore) => {
  const { doc, renderer, root, getSelection, closestWithin, collapseInto } = core;

  const lineRange = ({ parent, nodes }: Line) => {
    const range = doc.createRange();
    const first = nodes[0];
    const last = nodes.at(-1);

    range.selectNodeContents(parent);
    if (first) range.setStartBefore(first);
    if (last) range.setEndAfter(last);

    return range;
  };

  const linesAround = (range: Range) => {
    const el = root();
    const lines = el ? collectLines(el) : [];
    const ranges = lines.map(lineRange);
    const start = ranges.findIndex((line) => line.compareBoundaryPoints(Range.START_TO_END, range) >= 0);
    const end = ranges.filter((line) => line.compareBoundaryPoints(Range.END_TO_START, range) <= 0).length - 1;

    return { lines, start, end };
  };

  const cellOf = (line: Line) => closestWithin(line.parent, 'td, th, caption');

  const isRuleBetween = (first: Line, second: Line) => {
    const between = doc.createRange();

    between.setStart(lineRange(first).endContainer, lineRange(first).endOffset);
    between.setEnd(lineRange(second).startContainer, lineRange(second).startOffset);

    return holdsRule(between.cloneContents());
  };

  const holdsRule = (node: Node): boolean =>
    node.nodeName === 'HR' || node.nodeName === 'TABLE' || [...node.childNodes].some(holdsRule);

  const isPreformatted = (line: Line) => !!closestWithin(line.parent, 'pre');

  const isEmptyLine = (line: Line) => line.nodes.every(isBlank);

  const remove = (node: ChildNode) => {
    if (node.parentNode) renderer.removeChild(node.parentNode, node);
  };

  const pruneBlank = (nodes: ChildNode[]) => {
    for (const node of nodes) {
      if (isAtom(node) || node.nodeName === 'BR') continue;
      if (node instanceof Text) {
        if (!node.data) remove(node);
      } else {
        pruneBlank([...node.childNodes]);
        if (!node.firstChild) remove(node);
      }
    }
  };

  const attached = ({ parent, nodes }: Line): Line => ({
    parent,
    nodes: nodes.filter((node) => node.parentNode === parent),
  });

  const trimEdge = (line: Line, edge: 'start' | 'end') => {
    if (isPreformatted(line)) return;

    const text = edgeText(line.nodes, edge === 'start' ? 'firstChild' : 'lastChild');

    if (text) text.data = text.data.replace(edge === 'start' ? /^[ \t\r\n]+/ : /[ \t\r\n]+$/, '');
  };

  const dropFillerBreak = (line: Line) => {
    const last = line.nodes.at(-1);

    if (last?.nodeName === 'BR') remove(last);
  };

  const fillEmpty = (line: Line) => {
    const { parent, nodes } = attached(line);

    if (!nodes.every(isBlank) || nodes.some(holdsBreak)) return;

    renderer.insertBefore(parent, renderer.createElement('br'), nodes[0] ?? parent.firstChild);
  };

  const caretAtStart = (line: Line) => {
    const { parent, nodes } = attached(line);
    const text = edgeText(nodes, 'firstChild');

    if (text) collapseInto(text, 0);
    else collapseInto(parent, nodes[0] ? [...parent.childNodes].indexOf(nodes[0]) : 0);
  };

  const caretAtEnd = (line: Line) => {
    const { parent, nodes } = attached(line);
    const last = nodes.at(-1);
    const text = edgeText(nodes, 'lastChild');

    if (text) collapseInto(text, text.length);
    else collapseInto(parent, last ? [...parent.childNodes].indexOf(last) + 1 : 0);
  };

  /** The nodes that move up: all of the line, or only the first line of a code block. */
  const takeNodes = (line: Line): ChildNode[] => {
    if (!isPreformatted(line)) return line.nodes;

    const range = lineRange(line);
    const [text = '', ...rest] = range.toString().split('\n');

    line.nodes.forEach(remove);
    if (rest.join('')) renderer.appendChild(line.parent, renderer.createText(rest.join('\n')));

    return text ? [renderer.createText(text)] : [];
  };

  const withBlockColors = (nodes: ChildNode[], options: { from: HTMLElement; to: HTMLElement }): ChildNode[] => {
    const { from, to } = options;
    const span = renderer.createElement('span') as HTMLElement;

    for (const property of ['color', 'background-color']) {
      const color = from.style.getPropertyValue(property);

      if (color && color !== to.style.getPropertyValue(property)) renderer.setStyle(span, { [property]: color });
    }

    if (!span.style.length || !nodes.length) return nodes;

    nodes.forEach((node) => renderer.appendChild(span, node));

    return [span];
  };

  /** Removes what the moved line left behind; a list item that kept only a nested list gives up its items. */
  const removeShell = (shell: HTMLElement) => {
    let current: HTMLElement | null = shell;

    while (current && current !== root() && !current.matches('td, th, caption')) {
      const parent: HTMLElement | null = current.parentElement;
      const rest = [...current.childNodes].filter((node) => isBlock(node) || !isBlank(node));

      if (rest.length) {
        if (current.tagName !== 'LI' || !parent || !rest.every((node) => LIST.test(node.nodeName))) return;

        const previous = current.previousElementSibling;

        for (const list of rest) {
          if (previous) renderer.appendChild(previous as HTMLElement, list);
          else for (const item of [...list.childNodes]) renderer.insertBefore(parent, item, current);
        }
      }

      remove(current);
      if (rest.length) return;
      current = parent;
    }
  };

  const joinLines = (first: Line, second: Line) => {
    const intoCode = isPreformatted(first);
    const wasEmpty = isEmptyLine(first);

    if (intoCode && second.nodes.some(holdsAtom)) {
      caretAtEnd(first);

      return;
    }

    dropFillerBreak(first);
    trimEdge(attached(first), 'end');
    trimEdge(second, 'start');
    if (isEmptyLine(second)) dropFillerBreak(second);
    pruneBlank(second.nodes);

    const start = attached(first);
    const anchor = start.nodes.at(-1)?.nextSibling ?? (start.nodes.length ? null : start.parent.firstChild);
    let moved = takeNodes(attached(second));

    if (intoCode) {
      const text = moved.map(textWithBreaks).join('');

      moved.forEach(remove);
      moved = text ? [renderer.createText(text)] : [];
    } else {
      moved = withBlockColors(moved, { from: second.parent, to: first.parent });
    }

    moved.forEach((node) => renderer.insertBefore(start.parent, node, anchor));

    const shell = second.parent.parentElement;

    removeShell(second.parent.tagName === 'CODE' && shell && !second.parent.firstChild ? shell : second.parent);

    const joined = { parent: start.parent, nodes: [...start.nodes, ...moved] };

    fillEmpty(joined);
    if (wasEmpty) caretAtStart(joined);
    else caretAtEnd(start);
  };

  const areJoinable = (first: Line | undefined, second: Line | undefined): boolean =>
    !!first && !!second && first !== second && cellOf(first) === cellOf(second);

  /** Joins the caret's line with its neighbour when the caret stands at the edge between the two. */
  const joinAtCaret = (direction: 'backward' | 'forward') => {
    const range = getSelection()?.range;

    if (!range?.collapsed) return false;

    const { lines, start } = linesAround(range);
    const line = lines[start];

    if (!line) return false;

    const outside = lineRange(line);

    if (direction === 'backward') outside.setEnd(range.startContainer, range.startOffset);
    else outside.setStart(range.startContainer, range.startOffset);

    const rest = outside.cloneContents();
    const breaks = [...rest.childNodes].filter(holdsBreak).length;

    if (!isBlank(rest) || breaks > (direction === 'backward' ? 0 : 1)) return false;
    if (isPreformatted(line) && /[ \n]/.test(rest.textContent ?? '')) return false;

    const [first, second] = direction === 'backward' ? [lines[start - 1], line] : [line, lines[start + 1]];

    if (!first || !second || !areJoinable(first, second) || isEmptyLine(second) || isRuleBetween(first, second)) {
      return false;
    }

    joinLines(first, second);

    return true;
  };

  /** Deletes a range that reaches over several blocks. `false` leaves it to the browser. */
  const deleteAcrossBlocks = (range: Range | null | undefined, options: { split?: boolean } = {}) => {
    if (!range || range.collapsed || !root()?.contains(range.commonAncestorContainer)) return false;

    const { lines, start, end } = linesAround(range);
    const first = lines[start];
    const second = lines[end];

    if (!first || !second || start >= end || !areJoinable(first, second)) return false;

    const target = range.cloneRange();
    const from = lineRange(first);
    const to = lineRange(second);

    if (target.compareBoundaryPoints(Range.START_TO_START, from) < 0) {
      target.setStart(from.startContainer, from.startOffset);
    }

    if (target.compareBoundaryPoints(Range.END_TO_END, to) > 0) target.setEnd(to.endContainer, to.endOffset);

    target.deleteContents();
    pruneBlank([...first.nodes, ...second.nodes]);

    if (options.split) {
      fillEmpty(first);
      fillEmpty(second);
      caretAtStart(second);
    } else {
      joinLines(attached(first), attached(second));
    }

    return true;
  };

  const insertBreak = () => {
    const range = getSelection()?.range;

    if (!range) return;

    const lineBreak = renderer.createElement('br') as HTMLElement;

    range.insertNode(lineBreak);

    const next = lineBreak.nextSibling;

    // A line break at the end of a block shows a new line only when another one follows it.
    if (!next || (!next.nextSibling && next instanceof Text && !next.data))
      lineBreak.after(renderer.createElement('br'));

    collapseInto(lineBreak.parentNode as Node, [...(lineBreak.parentNode as Node).childNodes].indexOf(lineBreak) + 1);
  };

  return { joinAtCaret, deleteAcrossBlocks, insertBreak, withBlockColors };
};

export type RichTextEditorDomJoin = ReturnType<typeof createRichTextEditorDomJoin>;
