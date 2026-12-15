import {
  animationFrames,
  debounceTime,
  defer,
  filter,
  from,
  map,
  Observable,
  of,
  pairwise,
  startWith,
  switchMap,
  take,
} from 'rxjs';
import { CutEdge, cutEdgesOf } from './cut-edge.mjs';
import { isCroppedByFrame } from './image-crop.mjs';
import { frameScaleOf } from './own-part';
import { overpaintsOf, PaintedBox } from './overpaint.mjs';
import { contrastLabelOf, lowContrastOf, Rgba } from './text-contrast.mjs';

export type LayoutKind = 'cut' | 'scroll' | 'ellipsis' | 'spill' | 'contrast' | 'faded' | 'overpaint' | 'small';

export type LayoutFact = {
  kind: LayoutKind;
  label: string;
  colourTheme?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cutEdges: CutEdge[];
};

export type LayoutScope = { frame: HTMLElement; ownPart?: string };

const TOLERANCE = 1;

const isInside = (element: Element, selector: string) => {
  for (let up: Element | null = element; up; up = up.parentElement) if (up.matches(selector)) return true;

  return false;
};

const isCut = (box: DOMRect, by: DOMRect) =>
  box.left < by.left - TOLERANCE ||
  box.top < by.top - TOLERANCE ||
  box.right > by.right + TOLERANCE ||
  box.bottom > by.bottom + TOLERANCE;

const transformsItself = (style: CSSStyleDeclaration) =>
  style.transform !== 'none' || style.rotate !== 'none' || style.scale !== 'none';

const layoutBoxOf = (element: Element, scale: number) => {
  const box = element.getBoundingClientRect();

  if (!(element instanceof HTMLElement) || !transformsItself(getComputedStyle(element))) return box;

  const width = element.offsetWidth * scale;
  const height = element.offsetHeight * scale;

  return new DOMRect(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
};

const clipsOverflow = (element: Element) => {
  const { overflowX, overflowY } = getComputedStyle(element);

  return [overflowX, overflowY].some((value) => value === 'hidden' || value === 'clip');
};

const overflowsItself = (element: Element, style: CSSStyleDeclaration) =>
  element.clientWidth > 0 &&
  (element.scrollWidth > element.clientWidth + TOLERANCE ||
    element.scrollHeight > element.clientHeight + parseFloat(style.fontSize) / 2);

const labelOf = (element: Element) => {
  const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ');

  return text ? `${element.localName} "${text.slice(0, 40)}"` : element.localName;
};

const segmentOf = (element: Element) => {
  const [first] = element.classList;

  return element.id ? `${element.localName}#${element.id}` : `${element.localName}${first ? `.${first}` : ''}`;
};

const nthOf = (element: Element) => {
  const siblings = [...(element.parentElement?.children ?? [])];
  const same = siblings.filter((sibling) => segmentOf(sibling) === segmentOf(element));

  return same.length > 1 ? `:nth-child(${siblings.indexOf(element) + 1})` : '';
};

const MAX_PATH_SEGMENTS = 4;

/** A short selector path from `from` (the clipper, numbered when repeated) down to `element`. */
const pathOf = (element: Element, { from, root }: { from: Element; root: Element }) => {
  const segments: string[] = [];

  for (let up: Element | null = element; up && up !== root; up = up.parentElement) {
    segments.unshift(up === from ? `${segmentOf(up)}${nthOf(up)}` : segmentOf(up));
    if (up === from) break;
  }

  return segments.length > MAX_PATH_SEGMENTS
    ? [segments[0], '…', ...segments.slice(-(MAX_PATH_SEGMENTS - 2))].join(' > ')
    : segments.join(' > ');
};

const overhangOf = (box: DOMRect, clip: DOMRect) =>
  Math.round(Math.max(clip.left - box.left, clip.top - box.top, box.right - clip.right, box.bottom - clip.bottom));

const clipperLabelOf = (clipper: Element, root: Element) => {
  if (clipper === root) return 'vom Rand der Zelle';

  const { overflowX, overflowY } = getComputedStyle(clipper);
  const rule = overflowX === overflowY ? overflowX : `${overflowX} ${overflowY}`;

  return `von ${segmentOf(clipper)}${nthOf(clipper)} (overflow: ${rule})`;
};

const cutLabelOf = (
  element: Element,
  {
    cut,
    root,
    cellWidth,
  }: { cut: { box: DOMRect; clip: DOMRect; clipper: Element }; root: HTMLElement; cellWidth: number },
) => {
  const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ');
  const name = pathOf(element, { from: cut.clipper, root });

  return (
    `${name}${text ? ` "${text.slice(0, 40)}"` : ''} bei ${Math.round(cellWidth)}px, ` +
    `abgeschnitten ${clipperLabelOf(cut.clipper, root)} um ${overhangOf(cut.box, cut.clip)}px`
  );
};

const scrollsOn = (element: Element) => {
  const { overflowX, overflowY } = getComputedStyle(element);
  const scrolls = (value: string) => value === 'auto' || value === 'scroll';

  return { x: scrolls(overflowX), y: scrolls(overflowY) };
};

const withinScroller = (box: DOMRect, scroller: Element) => {
  const { x, y } = scrollsOn(scroller);

  if (!x && !y) return box;

  const area = scroller.getBoundingClientRect();
  const within = (value: number, [low, high]: [number, number]) => Math.min(Math.max(value, low), high);
  const left = x ? within(box.left, [area.left, area.right]) : box.left;
  const top = y ? within(box.top, [area.top, area.bottom]) : box.top;
  const right = x ? within(box.right, [area.left, area.right]) : box.right;
  const bottom = y ? within(box.bottom, [area.top, area.bottom]) : box.bottom;

  return new DOMRect(left, top, right - left, bottom - top);
};

const clipCuttingOf = (element: Element, { root, scale }: { root: HTMLElement; scale: number }) => {
  const box = layoutBoxOf(element, scale);
  const rootBox = root.getBoundingClientRect();
  const parents: Element[] = [];

  for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement)
    parents.push(parent);

  const reachable = parents.reduce(withinScroller, box);

  if (isCut(reachable, rootBox)) return { box: reachable, clip: rootBox, clipper: root as Element };

  let inside = box;

  for (const parent of parents) {
    const parentBox = parent.getBoundingClientRect();

    if (clipsOverflow(parent) && isCut(withinScroller(inside, parent), parentBox) && !isCroppedByFrame(element, parent))
      return { box: inside, clip: parentBox, clipper: parent };

    inside = withinScroller(inside, parent);
  }

  return null;
};

const ownTextBoxOf = (element: Element) => {
  const texts = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
  const range = element.ownerDocument.createRange();

  if (texts[0] && texts.at(-1)) {
    range.setStartBefore(texts[0]);
    range.setEndAfter(texts.at(-1) as Node);
  }

  return range.getBoundingClientRect();
};

const straddles = ([low, high]: [number, number], edge: number) => low < edge - TOLERANCE && high > edge + TOLERANCE;

/** The scroller whose visible edge runs through the element's own text at rest, so the text reads only after a scroll. */
const scrollEdgeCutOf = (element: Element, root: HTMLElement) => {
  if (!hasOwnText(element)) return null;

  const text = ownTextBoxOf(element);

  for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
    const { x, y } = scrollsOn(parent);
    if (!x && !y) continue;

    const area = parent.getBoundingClientRect();
    const cutX = x && (straddles([text.left, text.right], area.left) || straddles([text.left, text.right], area.right));
    const cutY = y && (straddles([text.top, text.bottom], area.top) || straddles([text.top, text.bottom], area.bottom));

    if (cutX || cutY) return { box: text, clip: area, clipper: parent as Element };
  }

  return null;
};

const cutsOwnText = (element: Element, { clip }: { clip: DOMRect }) => {
  if (!hasOwnText(element)) return false;

  const style = getComputedStyle(element);

  return transformsItself(style) || isCut(ownTextBoxOf(element), clip);
};

const doesNotWrap = (style: CSSStyleDeclaration) =>
  style.textWrapMode === 'nowrap' || style.whiteSpace === 'nowrap' || style.whiteSpace === 'pre';

const visibleEllipsisOf = (element: Element) => {
  const style = getComputedStyle(element);
  const texts = [...element.childNodes].filter((node) => node instanceof Text && node.data.trim());
  const [text] = texts;

  if (
    !(element instanceof HTMLElement) ||
    texts.length !== 1 ||
    !(text instanceof Text) ||
    !doesNotWrap(style) ||
    style.direction !== 'ltr' ||
    style.writingMode !== 'horizontal-tb' ||
    style.textTransform !== 'none' ||
    transformsItself(style) ||
    element.scrollLeft
  )
    return null;

  const range = element.ownerDocument.createRange();
  range.selectNodeContents(text);
  // Chromium returns the original text rect followed by the painted prefix rect for an ellipsized text run.
  const [line, painted, extra] = range.getClientRects();

  if (
    !line ||
    !painted ||
    extra ||
    line.left !== painted.left ||
    line.top !== painted.top ||
    line.height !== painted.height ||
    line.right <= painted.right
  )
    return null;

  const start = text.data.length - text.data.trimStart().length;
  const label = text.data.trim();
  let visible = '';

  range.setStart(text, start);
  for (const { index, segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(label)) {
    range.setEnd(text, start + index + segment.length);
    const prefix = range.getBoundingClientRect();

    if (Math.abs(prefix.left - line.left) > TOLERANCE) return null;
    if (prefix.right > painted.right) break;
    visible += segment;
  }

  return visible && visible !== label ? `${visible.trimEnd()}…` : null;
};

const ellipsisLabelOf = (element: Element, cellWidth: number) => {
  const visible = visibleEllipsisOf(element);

  return `${labelOf(element)}${visible ? ` → "${visible}"` : ''} bei ${Math.round(cellWidth)}px`;
};

const minContentWidthOf = (element: Element, style: CSSStyleDeclaration) => {
  const range = element.ownerDocument.createRange();

  if (doesNotWrap(style)) {
    range.selectNodeContents(element);

    return range.getBoundingClientRect().width;
  }

  let widest = 0;
  for (const node of element.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE) continue;

    for (const word of (node.textContent ?? '').matchAll(/\S+/gu)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      widest = Math.max(widest, range.getBoundingClientRect().width);
    }
  }

  return widest;
};

/** A text element cut only because its container is too wide: its own content would wrap into the clip box. */
const isStretchedPast = (element: Element, { box, clip }: { box: DOMRect; clip: DOMRect }) => {
  if (!element.textContent?.trim()) return false;
  if (box.left < clip.left - TOLERANCE || box.top < clip.top - TOLERANCE || box.bottom > clip.bottom + TOLERANCE)
    return false;

  const style = getComputedStyle(element);
  const scale = element instanceof HTMLElement && element.offsetWidth ? box.width / element.offsetWidth : 1;
  const start = box.left + (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) * scale;

  return start + minContentWidthOf(element, style) <= clip.right + TOLERANCE;
};

const HIDDEN = '[hidden], [inert], [aria-hidden="true"]';

const isCollapsedBy = (element: Element, root: HTMLElement) => {
  for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
    if (!clipsOverflow(parent)) continue;

    const { width, height } = parent.getBoundingClientRect();
    if (width < TOLERANCE || height < TOLERANCE) return true;
  }

  return false;
};

const isMarkedHidden = (element: Element) => {
  for (let up: Element | null = element; up; up = up.parentElement) if (up.matches(HIDDEN)) return true;

  return false;
};

const isHiddenOnPurpose = (element: Element, root: HTMLElement) =>
  !element.checkVisibility({ visibilityProperty: true }) || isMarkedHidden(element) || isCollapsedBy(element, root);

const kindOf = (element: Element): LayoutKind | null => {
  if (!element.textContent?.trim()) return null;

  const style = getComputedStyle(element);

  if (!overflowsItself(element, style)) return null;

  if (style.textOverflow === 'ellipsis') return 'ellipsis';

  return style.overflowX === 'visible' && style.overflowY === 'visible' ? 'spill' : null;
};

const WHITE: Rgba = [255, 255, 255, 1];

const colorReader = () => {
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });

  return (value: string): Rgba | null => {
    if (!context) return null;

    context.clearRect(0, 0, 1, 1);
    context.fillStyle = 'transparent';
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;

    return [r, g, b, a / 255];
  };
};

const hasOwnText = (element: Element) =>
  [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());

const EXEMPT = 'svg, :disabled, [aria-disabled="true"], [inert]';

const isExempt = (element: Element, style: CSSStyleDeclaration) => {
  if (style.visibility !== 'visible') return true;

  for (let up: Element | null = element; up; up = up.parentElement) if (up.matches(EXEMPT)) return true;

  return false;
};

const isPositioned = ({ position }: CSSStyleDeclaration) => position === 'absolute' || position === 'fixed';

const paintsBehind = (layer: Element, child: Element) => {
  const style = getComputedStyle(layer);
  if (!isPositioned(style)) return false;
  if (Number.parseInt(style.zIndex, 10) < 0) return true;

  const childStyle = getComputedStyle(child);

  return (
    style.zIndex === 'auto' &&
    childStyle.position !== 'static' &&
    childStyle.zIndex === 'auto' &&
    !!(layer.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING)
  );
};

const covers = (layer: Element, { x, y }: { x: number; y: number }) => {
  const box = layer.getBoundingClientRect();

  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
};

const backdropsOf = ({ parent, child }: { parent: Element; child: Element }, point: { x: number; y: number }) =>
  [...parent.children]
    .filter((layer) => layer !== child && covers(layer, point) && paintsBehind(layer, child))
    .reverse();

const INTERACTING = ':hover, :active, :focus-visible';

const isPassing = (element: Element, root: HTMLElement) => {
  for (let up: Element | null = element; up; up = up.parentElement) {
    if (up.hasAttribute('data-et-force')) return true;
    if (up === root) continue;
    if (!root.contains(up)) continue;
    if (up.matches(INTERACTING) || up.getAnimations().some(({ playState }) => playState === 'running')) return true;
  }

  return false;
};

/**
 * The text elements of a drawing that fall under WCAG AA against the background they really sit on (`contrast`),
 * those faded by an opacity at rest rather than a muted text colour (`faded`), and text under 14px (`small`; the
 * product's own floor is applied when ready reads the report).
 */
const SMALL_TEXT_REPORT_PX = 14;

/** The nearest custom element around `element` inside `root`, which names the drawn piece better than its inner span. */
const componentOf = (element: Element, root: HTMLElement) => {
  for (let up: Element | null = element; up && up !== root; up = up.parentElement)
    if (up.localName.includes('-')) return up;

  return null;
};

const colourThemeOf = (element: Element, root: HTMLElement) => {
  for (let up: Element | null = element; up && up !== root.parentElement; up = up.parentElement) {
    const theme = Array.from(up.classList).find((name) => /^et-color--[\w-]+$/u.test(name));
    if (theme) return theme;
  }

  return undefined;
};

const textFactsOf = (root: HTMLElement) => {
  const readColor = colorReader();
  const layers = new Map<Element, { background: Rgba | null; image: boolean; opacity: number }>();
  const layerOf = (element: Element) => {
    const known = layers.get(element);
    if (known) return known;

    const style = getComputedStyle(element);
    const layer = {
      background: readColor(style.backgroundColor),
      image: style.backgroundImage !== 'none',
      opacity: Number.parseFloat(style.opacity) || 0,
    };
    layers.set(element, layer);

    return layer;
  };

  const found: { kind: 'contrast' | 'faded' | 'small'; element: Element; label: string; colourTheme?: string }[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;
    if (!hasOwnText(element) || element.localName === 'style') continue;

    const style = getComputedStyle(element);
    const text = readColor(style.color);
    const box = element.getBoundingClientRect();
    if (!text || !box.width || !box.height || isExempt(element, style)) continue;

    const fontPx = Number.parseFloat(style.fontSize);
    if (fontPx < SMALL_TEXT_REPORT_PX) {
      const owner = componentOf(element, root);
      found.push({ kind: 'small', element, label: `${owner ? labelOf(owner) : labelOf(element)} ${fontPx}px` });
    }

    let opacity = 1;
    for (let up: Element | null = element; up && up !== root.parentElement; up = up.parentElement)
      opacity *= layerOf(up).opacity;

    if (opacity > 0 && opacity < 1 && !isPassing(element, root))
      found.push({ kind: 'faded', element, label: `${labelOf(element)} (opacity ${Math.round(opacity * 100) / 100})` });

    const backgrounds: Rgba[] = [];
    let unknown = false;
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    walk: for (let up: Element | null = element, child: Element | null = null; up; child = up, up = up.parentElement) {
      const behind = child ? backdropsOf({ parent: up, child }, centre) : [];
      for (const layer of [...behind, up]) {
        const { background, image, opacity } = layerOf(layer);
        if (image) unknown = true;
        if (unknown || !background) break walk;
        const painted: Rgba =
          layer === up ? background : [background[0], background[1], background[2], background[3] * opacity];
        backgrounds.push(painted);
        if (painted[3] >= 1) break walk;
      }
    }
    if (unknown) continue;

    const low = lowContrastOf({
      text,
      opacity,
      backgrounds,
      base: WHITE,
      fontPx,
      weight: Number.parseFloat(style.fontWeight) || 400,
    });

    if (low)
      found.push({
        kind: 'contrast',
        element,
        label: contrastLabelOf(labelOf(element), low),
        colourTheme: colourThemeOf(element, root),
      });
  }

  return found;
};

const SECTION = 'section, header, footer, aside, main';

const sectionOf = (element: Element, root: HTMLElement): PaintedBox['section'] => {
  for (let up: Element | null = element; up && up !== root; up = up.parentElement)
    if (up.matches(SECTION)) return { key: nodePathOf(up, root), label: segmentOf(up) };

  return null;
};

const nodePathOf = (element: Element, root: Element) => {
  const path: number[] = [];

  for (let up: Element | null = element; up && up !== root; up = up.parentElement)
    path.push(up.parentElement ? [...up.parentElement.children].indexOf(up) : 0);

  return path.join('/');
};

const visibleBoxOf = (element: Element, root: HTMLElement) => {
  let { left, top, right, bottom } = element.getBoundingClientRect();

  for (let up = element.parentElement; up && up !== root.parentElement; up = up.parentElement) {
    if (!clipsOverflow(up)) continue;

    const clip = up.getBoundingClientRect();
    left = Math.max(left, clip.left);
    top = Math.max(top, clip.top);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }

  return new DOMRect(left, top, Math.max(right - left, 0), Math.max(bottom - top, 0));
};

const isDecoration = (
  element: Element,
  { style, background }: { style: CSSStyleDeclaration; background: Rgba | null },
) => {
  if (element.textContent?.trim() || (style.position !== 'absolute' && style.position !== 'fixed')) return false;
  if (!element.matches('[aria-hidden="true"]') && style.pointerEvents !== 'none') return false;

  return style.backgroundImage !== 'none' || (!!background && background[3] > 0);
};

/**
 * The decoration layers (positioned, textless, `aria-hidden` or without pointer events, painting a background) that
 * reach onto text of another section, as `{ decoration, label }`. A section is the nearest `section`, `header`,
 * `footer`, `aside` or `main` ancestor.
 */
const overpaintFactsOf = (root: HTMLElement) => {
  const readColor = colorReader();
  const decorations: (PaintedBox & { element: Element })[] = [];
  const texts: PaintedBox[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;
    if (element.localName === 'style' || element.localName === 'script') continue;

    const style = getComputedStyle(element);
    const visible = element.checkVisibility({ visibilityProperty: true, opacityProperty: true });

    if (visible && isDecoration(element, { style, background: readColor(style.backgroundColor) })) {
      const box = visibleBoxOf(element, root);
      if (box.width && box.height)
        decorations.push({
          element,
          label: segmentOf(element),
          section: sectionOf(element, root),
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        });
    } else if (hasOwnText(element) && visible && !isMarkedHidden(element)) {
      const box = element.getBoundingClientRect();
      if (box.width && box.height)
        texts.push({
          label: labelOf(element),
          section: sectionOf(element, root),
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
        });
    }
  }

  return overpaintsOf(decorations, texts);
};

/**
 * The leaf elements of a drawing whose layout breaks: `cut` is text whose glyphs reach past the direction root or
 * past a clipping ancestor (an image or surface running past the edge is bleed, not `cut`), `scroll` is text the
 * visible edge of a scroller runs through at rest, `ellipsis` is shortened by text-overflow, `spill` has text running out of its own visible box, `contrast`
 * is text under WCAG AA against its background, `faded` is text dimmed by an opacity at rest. An element
 * that rotates or scales itself counts with its layout box, so a rotated corner is not `cut`. A text element that is
 * cut only because its container is too wide is not `cut` when the same clip box cuts an element whose own content
 * forces the width. Content hidden on purpose
 * (invisible, `hidden`, `inert`, `aria-hidden`, or inside a clipping box collapsed to zero) counts as none of them.
 * Positions are relative to `frame`. With `ownPart`, a selector, only elements inside a match are reported.
 */
export const layoutFactsOf = (root: HTMLElement, { frame, ownPart = '' }: LayoutScope): LayoutFact[] => {
  const inOwnPart = (element: Element) => !ownPart || isInside(element, ownPart);
  const frameBox = frame.getBoundingClientRect();
  const scale = frameScaleOf(frame, frameBox);
  const cellWidth = root.getBoundingClientRect().width / scale;
  const found: LayoutFact[] = [];
  const inFrame = (rect: DOMRect) => ({
    x: (rect.left - frameBox.left) / scale,
    y: (rect.top - frameBox.top) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  });

  const stretched: { clipper: Element; fact: LayoutFact }[] = [];
  const forcing = new Set<Element>();
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;

    if (element.childElementCount || element.localName === 'style' || !inOwnPart(element)) continue;

    const box = element.getBoundingClientRect();

    if (!box.width || !box.height || isHiddenOnPurpose(element, root)) continue;

    const clipCut = clipCuttingOf(element, { root, scale });
    const cut = clipCut && cutsOwnText(element, clipCut) ? clipCut : null;
    const scrollCut = cut ? null : scrollEdgeCutOf(element, root);
    const shown = cut ?? scrollCut;
    const kind = cut ? 'cut' : (kindOf(element) ?? (scrollCut ? 'scroll' : null));

    if (!kind) continue;

    const fact: LayoutFact = {
      kind,
      label:
        shown && (kind === 'cut' || kind === 'scroll')
          ? cutLabelOf(element, { cut: shown, root, cellWidth })
          : kind === 'ellipsis'
            ? ellipsisLabelOf(element, cellWidth)
            : labelOf(element),
      ...inFrame(box),
      cutEdges: cut ? cutEdgesOf(inFrame(cut.box), inFrame(cut.clip)) : [],
    };

    if (cut && isStretchedPast(element, cut)) {
      stretched.push({ clipper: cut.clipper, fact });
      continue;
    }
    if (cut) forcing.add(cut.clipper);
    found.push(fact);
  }

  for (const { clipper, fact } of stretched) if (!forcing.has(clipper)) found.push(fact);

  for (const { element, ...fact } of textFactsOf(root).filter(({ element }) => inOwnPart(element)))
    found.push({ ...fact, ...inFrame(element.getBoundingClientRect()), cutEdges: [] });

  for (const { decoration, label } of overpaintFactsOf(root).filter(({ decoration }) => inOwnPart(decoration.element)))
    found.push({ kind: 'overpaint', label, ...inFrame(decoration.element.getBoundingClientRect()), cutEdges: [] });

  return found;
};

const SETTLE_ROUNDS = 5;
const QUIET_MS = 150;

const finiteAnimationsOf = (root: HTMLElement) =>
  root.getAnimations({ subtree: true }).filter(({ effect }) => {
    const end = effect?.getComputedTiming().endTime;
    return typeof end === 'number' && Number.isFinite(end);
  });

const mutations$ = (root: HTMLElement) =>
  new Observable<void>((subscriber) => {
    // eslint-disable-next-line ethlete/no-native-observers -- a plain function with no injection context, bundled into a spec page
    const observer = new MutationObserver(() => subscriber.next());
    observer.observe(root, { subtree: true, attributes: true, childList: true, characterData: true });

    return () => observer.disconnect();
  });

const quiet$ = (root: HTMLElement) => mutations$(root).pipe(startWith(undefined), debounceTime(QUIET_MS), take(1));

const scrollDrivenProgressOf = (root: HTMLElement) =>
  root
    .getAnimations({ subtree: true })
    .filter(({ timeline }) => !!timeline && !(timeline instanceof DocumentTimeline))
    .map(({ effect }) => effect?.getComputedTiming().progress ?? null);

const restingFacts$ = (root: HTMLElement, scope: LayoutScope): Observable<LayoutFact[]> =>
  defer(() => {
    if (!scrollDrivenProgressOf(root).length) return of(layoutFactsOf(root, scope));

    return animationFrames().pipe(
      map(() => {
        const facts = layoutFactsOf(root, scope);
        return { facts, read: JSON.stringify([scrollDrivenProgressOf(root), facts]) };
      }),
      pairwise(),
      filter(([previous, current]) => previous.read === current.read),
      take(1),
      map(([, { facts }]) => facts),
    );
  });

/**
 * `layoutFactsOf` for the settled drawing: it waits for running transitions and finite animations to end and for the
 * drawing to stop changing, so a text that fades in, by a transition, a script or a scroll timeline, is measured at its
 * resting opacity and colour, not mid-fade.
 */
export const settledLayoutFacts$ = (root: HTMLElement, scope: LayoutScope): Observable<LayoutFact[]> => {
  const settle = (round: number): Observable<LayoutFact[]> =>
    defer(() => {
      const running = finiteAnimationsOf(root);
      if (running.length && round < SETTLE_ROUNDS)
        return from(Promise.allSettled(running.map(({ finished }) => finished))).pipe(
          switchMap(() => settle(round + 1)),
        );

      return quiet$(root).pipe(
        switchMap(() =>
          finiteAnimationsOf(root).length && round < SETTLE_ROUNDS ? settle(round + 1) : restingFacts$(root, scope),
        ),
      );
    });

  return settle(0);
};
