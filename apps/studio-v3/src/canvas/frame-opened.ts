/* eslint-disable ethlete/no-dom-query -- the opened content is the agent's own markup; no Angular query sees it */
import { NOT_KEPT } from './kept-page';

type Rows = { top: number; bottom: number };
type Edges = Rows & { left: number; right: number };

const DRAWN_ELEMENTS = 'img, svg, video, canvas, input, select, textarea, progress, meter';

const overlapOf = (one: Edges, other: Edges): Edges => ({
  left: Math.max(one.left, other.left),
  top: Math.max(one.top, other.top),
  right: Math.min(one.right, other.right),
  bottom: Math.min(one.bottom, other.bottom),
});

const edgesOf = (node: Element | Text): Edges => {
  if (node instanceof Element) return node.getBoundingClientRect();
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);

  return range.getBoundingClientRect();
};

/** The texts, pictures and fields `box` shows, with their rows in the window. A plain surface is none: a backdrop covers the whole page. */
const contentIn = (box: HTMLElement, entering: readonly Element[] = []) => {
  const shown = new Map<Node, Rows>();
  const frame = edgesOf(box);
  const add = (node: Element | Text, clip: Edges) => {
    const { left, top, right, bottom } = overlapOf(edgesOf(node), clip);
    if (right - left >= 1 && bottom - top >= 1) shown.set(node, { top, bottom });
  };
  const walk = (element: Element, outer: Edges) => {
    const { display, position, overflowX, overflowY } = getComputedStyle(element);
    if (display === 'none') return;
    const clip = position === 'fixed' ? frame : outer;
    const isVisible = element.checkVisibility({
      opacityProperty: !entering.some((moving) => moving.contains(element)),
      visibilityProperty: true,
    });
    if (element.matches(DRAWN_ELEMENTS)) {
      if (isVisible) add(element, clip);

      return;
    }
    const own = edgesOf(element);
    const inner =
      display === 'contents' || display === 'inline'
        ? clip
        : overlapOf(clip, {
            left: overflowX === 'visible' ? -Infinity : own.left,
            right: overflowX === 'visible' ? Infinity : own.right,
            top: overflowY === 'visible' ? -Infinity : own.top,
            bottom: overflowY === 'visible' ? Infinity : own.bottom,
          });
    for (const node of element.childNodes) {
      if (node instanceof Element) walk(node, inner);
      else if (isVisible && node instanceof Text && node.data.trim()) add(node, inner);
    }
  };
  // The presses come before the frame is as high as its page: only what is fixed to the frame ends with it.
  for (const page of box.querySelectorAll(`[data-design-host]${NOT_KEPT}`))
    walk(page, { left: frame.left, right: frame.right, top: -Infinity, bottom: Infinity });

  return shown;
};

const openedContents = new WeakMap<HTMLElement, WeakSet<Node>>();

/** Call before elements of the frame `box` are pressed; the function it returns, called when the presses are done, keeps what they brought into view for `openedRowsOf`. */
export const watchOpened = (box: HTMLElement) => {
  // The page can still fade in when the presses begin: what a running animation holds transparent is no closed content.
  const entering = box
    .getAnimations({ subtree: true })
    .flatMap(({ playState, effect }) =>
      playState === 'running' && effect instanceof KeyframeEffect ? (effect.target ?? []) : [],
    );
  const closed = contentIn(box, entering);
  // A picture that still loads has no size yet, and gets one without any press.
  const loading = new Set<Node>([...box.querySelectorAll('img')].filter((image) => !image.naturalWidth));
  openedContents.delete(box);

  return () => {
    const opened = [...contentIn(box).keys()].filter((node) => !closed.has(node) && !loading.has(node));
    openedContents.set(box, new WeakSet(opened));
  };
};

/** The rows of the window with the content that the presses in the frame `box` brought into view; null when they brought none. */
export const openedRowsOf = (box: HTMLElement): Rows | null => {
  const kept = openedContents.get(box);
  if (!kept) return null;
  const opened = [...contentIn(box)].filter(([node]) => kept.has(node)).map(([, rows]) => rows);

  return opened.length
    ? { top: Math.min(...opened.map(({ top }) => top)), bottom: Math.max(...opened.map(({ bottom }) => bottom)) }
    : null;
};
