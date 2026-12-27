import { RichTextEditorDomCore } from './rich-text-editor-dom-core';

/** A run of inline content; a list item with a nested list holds one of its own and one per nested item. */
type Line = { parent: HTMLElement; nodes: ChildNode[] };

/** Whether a person sees a space right before and right after a selection. */
type CutSpaces = { before: boolean; after: boolean };

const LINE_BLOCK =
  /^(?:P|DIV|H[1-6]|UL|OL|LI|DL|DT|DD|BLOCKQUOTE|PRE|TABLE|CAPTION|COLGROUP|THEAD|TBODY|TFOOT|TR|TH|TD|FIGURE|FIGCAPTION|HR|SECTION|ARTICLE)$/;
const LINELESS_BLOCK = /^(?:UL|OL|DL|TABLE|COLGROUP|THEAD|TBODY|TFOOT|TR)$/;
const LIST = /^(?:UL|OL)$/;
const COLLAPSIBLE_SPACE = /[ \t\r\n]/;
const NO_BREAK_SPACE = '\u00a0';
const ATOM_TEXT = '\ufffc';
const BREAK_TEXT = '\u2028';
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

const readLeaves = (node: Node): { node: Node; text: string }[] => {
  if (node.nodeName === 'BR') return [{ node, text: BREAK_TEXT }];
  if (isAtom(node)) return [{ node, text: ATOM_TEXT }];
  if (node instanceof Text) return [{ node, text: node.data }];

  return [...node.childNodes].flatMap(readLeaves);
};

const leafText = (node: Node) =>
  readLeaves(node)
    .map(({ text }) => text)
    .join('');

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
  const { doc, renderer, root, getSelection, closestWithin, collapseInto, removeFillerBreakAfter } = core;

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

  const holdsCodeSpaces = (line: Line) => isPreformatted(line) && line.nodes.some((node) => /\s/.test(leafText(node)));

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

  const trimEdge = (line: Line, options: { edge: 'start' | 'end'; keepSpace: boolean }) => {
    if (isPreformatted(line)) return;

    const { edge, keepSpace } = options;
    const text = edgeText(line.nodes, edge === 'start' ? 'firstChild' : 'lastChild');

    if (text) text.data = text.data.replace(edge === 'start' ? /^[ \t\r\n]+/ : /[ \t\r\n]+$/, keepSpace ? ' ' : '');
  };

  const readCutSpaces = (range: Range, { first, second }: { first: Line; second: Line }): CutSpaces => {
    const [kept, cutAfter, cutBefore, rest] = [
      lineRange(first),
      lineRange(first),
      lineRange(second),
      lineRange(second),
    ];

    kept.setEnd(range.startContainer, range.startOffset);
    cutAfter.setStart(range.startContainer, range.startOffset);
    cutBefore.setEnd(range.endContainer, range.endOffset);
    rest.setStart(range.endContainer, range.endOffset);

    return {
      before:
        /[^ \t\r\n\u2028][ \t\r\n]+$/.test(leafText(kept.cloneContents())) &&
        /^[ \t\r\n]*[^ \t\r\n\u2028]/.test(leafText(cutAfter.cloneContents())),
      after:
        /[^ \t\r\n\u2028]$/.test(leafText(cutBefore.cloneContents())) &&
        /^[ \t\r\n]+[^ \t\r\n\u2028]/.test(leafText(rest.cloneContents())),
    };
  };

  const showSpaces = (text: Text | null, edge: 'start' | 'end') => {
    const el = root();

    if (!text || !el?.contains(text) || closestWithin(text, 'pre')) return;

    const line = collectLines(el).find(({ nodes }) => nodes.some((node) => node.contains(text)));
    const leaves = line?.nodes.flatMap(readLeaves) ?? [];
    const index = leaves.findIndex(({ node }) => node === text);
    const textOf = (part: typeof leaves) => part.map((leaf) => leaf.text).join('');
    const previous = textOf(leaves.slice(0, index)).at(-1);
    const next = textOf(leaves.slice(index + 1)).at(0);
    const run = (edge === 'start' ? /^[ \t\r\n]*/ : /[ \t\r\n]*$/).exec(text.data);
    const from = run?.index ?? 0;

    for (let offset = from; offset < from + (run?.[0].length ?? 0); offset++) {
      const left = text.data[offset - 1] ?? previous ?? BREAK_TEXT;
      const right = text.data[offset + 1] ?? next ?? BREAK_TEXT;

      const isCollapsed = [left, right].some((char) => char === BREAK_TEXT || COLLAPSIBLE_SPACE.test(char));

      if (!isCollapsed) continue;

      // Inserting before deleting keeps a caret behind the space; the other order moves it in front.
      text.insertData(offset, NO_BREAK_SPACE);
      text.deleteData(offset + 1, 1);
    }
  };

  const dropFillerBreak = (line: Line) => {
    const last = line.nodes.at(-1);

    if (last?.nodeName === 'BR') remove(last);
  };

  /** Whether the selection takes the content behind the last line break that stays, so that break is no filler. */
  const cutsLastLine = (range: Range, line: Line) => {
    const cut = lineRange(line);

    cut.setStart(range.startContainer, range.startOffset);

    const content = cut.cloneContents();

    return holdsBreak(content) || (isPreformatted(line) ? !!leafText(content) : !isBlank(content));
  };

  /** A line break at the end of a block shows a new line only when another one follows it. */
  const openLastLine = (line: Line) => {
    const { parent, nodes } = attached(line);
    const lastChar = nodes.map(leafText).join('').at(-1);
    const isNewline = lastChar === '\n' && isPreformatted(line);

    if (lastChar !== BREAK_TEXT && !isNewline) return;

    const filler = isNewline ? renderer.createText('\n') : renderer.createElement('br');

    renderer.insertBefore(parent, filler, nodes.at(-1)?.nextSibling ?? null);
  };

  const fillEmpty = (line: Line) => {
    const { parent, nodes } = attached(line);

    if (!nodes.every(isBlank) || nodes.some(holdsBreak) || holdsCodeSpaces(line)) return;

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

  /**
   * Chromium drops a space that is a text node of its own when the person types on (seen in Chromium 156),
   * and WebKit moves the caret to the end of the merged text (seen in WebKit 27.2).
   */
  const mergeTextsAtCaret = () => {
    const { startContainer: caretText, startOffset } = getSelection()?.range ?? {};

    if (!(caretText instanceof Text)) return;

    let first = caretText;
    let offset = startOffset ?? 0;

    while (first.previousSibling instanceof Text) {
      first = first.previousSibling;
      offset += first.length;
    }

    let merged: Node | null = first;

    while (merged instanceof Text && !merged.data) merged = merged.nextSibling;
    if (!(merged instanceof Text)) return;

    merged.parentNode?.normalize();
    collapseInto(merged, offset);
  };

  const joinLines = (options: {
    first: Line;
    second: Line;
    cutSpaces?: CutSpaces;
    keepsBreak?: boolean;
    insertsNext?: boolean;
  }) => {
    const { first, second, cutSpaces, keepsBreak, insertsNext } = options;
    const intoCode = isPreformatted(first);
    const hasLineAbove = !!keepsBreak && first.nodes.some(holdsBreak);
    const wasEmpty = !hasLineAbove && isEmptyLine(first) && !holdsCodeSpaces(first);

    if (intoCode && second.nodes.some(holdsAtom)) {
      caretAtEnd(first);

      return;
    }

    if (!keepsBreak) dropFillerBreak(first);
    trimEdge(attached(first), { edge: 'end', keepSpace: !!cutSpaces?.before });
    trimEdge(second, { edge: 'start', keepSpace: !!cutSpaces?.after });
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

    const isLastLineEmpty = moved.every((node) => isBlank(node) && !holdsBreak(node));

    // What is inserted next opens the line of a code block itself, and would leave the added newline behind it.
    // Must run before the caret is set: WebKit moves a caret behind the last break of a block to the line above.
    if (keepsBreak && isLastLineEmpty && !(insertsNext && intoCode)) openLastLine(start);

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

    joinLines({ first, second });

    return true;
  };

  /** Deletes a range that reaches over several blocks. `false` leaves it to the browser, and `insert` did not run. */
  const deleteAcrossBlocks = (
    range: Range | null | undefined,
    options: { split?: boolean; insert?: () => void } = {},
  ) => {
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

    const cutSpaces = readCutSpaces(target, { first, second });
    const keepsBreak = cutsLastLine(target, first);

    target.deleteContents();
    pruneBlank([...first.nodes, ...second.nodes]);

    const textBefore = edgeText(attached(first).nodes, 'lastChild');
    const textAfter = edgeText(attached(second).nodes, 'firstChild');

    if (options.split) {
      trimEdge(attached(first), { edge: 'end', keepSpace: cutSpaces.before });
      trimEdge(attached(second), { edge: 'start', keepSpace: cutSpaces.after });
      fillEmpty(first);
      if (keepsBreak) openLastLine(first);
      fillEmpty(second);
      caretAtStart(second);
    } else {
      joinLines({
        first: attached(first),
        second: attached(second),
        cutSpaces,
        keepsBreak,
        insertsNext: !!options.insert,
      });
    }

    options.insert?.();
    if (cutSpaces.after) showSpaces(textAfter, 'start');
    if (cutSpaces.before) showSpaces(textBefore, 'end');
    if (cutSpaces.before || cutSpaces.after) mergeTextsAtCaret();

    return true;
  };

  const insertBreak = () => {
    const range = getSelection()?.range;

    if (!range) return;

    const pre = closestWithin(range.startContainer, 'pre');

    if (pre) {
      const rest = doc.createRange();

      rest.selectNodeContents(pre);
      rest.setStart(range.startContainer, range.startOffset);

      // A line break at the end of a code block shows a new line only when another one follows it.
      const newline = renderer.createText(rest.toString() ? '\n' : '\n\n');

      range.insertNode(newline);
      removeFillerBreakAfter(newline);
      collapseInto(newline, 1);

      return;
    }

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
