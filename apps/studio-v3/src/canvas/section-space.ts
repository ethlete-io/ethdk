/* eslint-disable ethlete/no-dom-query -- the round render measures the agent's free markup inside a frame; no Angular query reaches that DOM */
import { outermostSectionsOf } from './free-page-frame';

type Edge = 'top' | 'bottom';

export type CarriedSpace = { id: string; top: number; bottom: number };

const LEAST_SPACE = 8;
const CLOSED = 'a, button, input, select, textarea, svg, img, video, canvas, [data-part-id], studio-media';

const isClear = (color: string) => color === 'transparent' || /[,/]\s*0\)$/u.test(color);

const groundBehind = (element: Element) => {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { backgroundColor } = getComputedStyle(at);
    if (!isClear(backgroundColor)) return backgroundColor;
  }

  return null;
};

const groundOf = (element: Element) => {
  const { backgroundColor } = getComputedStyle(element);

  return isClear(backgroundColor) ? groundBehind(element) : backgroundColor;
};

const drawsGround = (style: CSSStyleDeclaration, behind: string | null) =>
  (!isClear(style.backgroundColor) && style.backgroundColor !== behind) ||
  style.backgroundImage !== 'none' ||
  style.boxShadow !== 'none' ||
  (['Top', 'Bottom'] as const).some(
    (side) => parseFloat(style[`border${side}Width`]) > 0 && !isClear(style[`border${side}Color`]),
  );

const isOutOfFlow = ({ position }: CSSStyleDeclaration) => position === 'absolute' || position === 'fixed';

const hasLayer = (section: Element) => {
  const area = section.getBoundingClientRect();
  const isLayer = (style: CSSStyleDeclaration) => style.content !== 'none' && isOutOfFlow(style);

  return (
    (['::before', '::after'] as const).some((pseudo) => {
      const style = getComputedStyle(section, pseudo);

      return isLayer(style) && drawsGround(style, null);
    }) ||
    [...section.querySelectorAll('*')].some((element) => {
      if (!isOutOfFlow(getComputedStyle(element))) return false;
      const rect = element.getBoundingClientRect();

      return (
        rect.left <= area.left + 1 &&
        rect.right >= area.right - 1 &&
        rect.top <= area.top + 1 &&
        rect.bottom >= area.bottom - 1
      );
    })
  );
};

const childAt = (element: Element, edge: Edge) => {
  const nodes = [...element.childNodes].filter((node) => {
    if (node.nodeType === Node.TEXT_NODE) return !!node.textContent?.trim();
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    const style = getComputedStyle(node as Element);

    return style.display !== 'none' && !isOutOfFlow(style);
  });
  const node = nodes.at(edge === 'top' ? 0 : -1);

  return node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : null;
};

const stacksChildren = ({ display, flexDirection }: CSSStyleDeclaration) =>
  display === 'block' || display === 'flow-root' || (display === 'flex' && flexDirection.startsWith('column'));

const carriedAt = (section: Element, { edge, ground }: { edge: Edge; ground: string | null }) => {
  let style = getComputedStyle(section);
  let space = parseFloat(style.getPropertyValue(`padding-${edge}`));
  let at: Element | null = section;
  while (at && stacksChildren(style)) {
    at = childAt(at, edge);
    if (!at) break;
    style = getComputedStyle(at);
    space += parseFloat(style.getPropertyValue(`margin-${edge}`)) || 0;
    if (at.matches(CLOSED) || drawsGround(style, ground)) break;
    space += parseFloat(style.getPropertyValue(`padding-${edge}`));
  }

  return space > LEAST_SPACE ? Math.round(space) : 0;
};

const isBeside = (one: DOMRect, other: DOMRect) =>
  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > Math.min(one.height, other.height) / 2;

const isTouching = (one: DOMRect, other: DOMRect) =>
  Math.max(one.top, other.top) - Math.min(one.bottom, other.bottom) <= 1;

/** The sections of the page in `site` that bring empty room for a section above or below them, in pixels; one with a ground of its own needs that room itself. */
export const carriedSpacesOf = (site: Element): CarriedSpace[] => {
  const sections = outermostSectionsOf(site).filter((section) => {
    const style = getComputedStyle(section);

    return section.getBoundingClientRect().height > 0 && !isOutOfFlow(style);
  });
  const boxes = new Map(sections.map((section) => [section, section.getBoundingClientRect()]));

  return sections.flatMap((section) => {
    const box = boxes.get(section) as DOMRect;
    const others = sections.filter((other) => other !== section);
    if (section.hasAttribute('data-shared') || !others.length) return [];
    if (others.some((other) => isBeside(box, boxes.get(other) as DOMRect))) return [];
    const own = sections.filter((other) => !other.hasAttribute('data-shared'));
    const at = own.indexOf(section);
    const next = [own[at - 1], own[at + 1]].filter((other) => other !== undefined);
    const color = groundOf(section);
    // Sections of one colour that touch show no edge: the colour is the ground of the page, whoever paints it.
    const isOneGround =
      next.length > 0 &&
      next.every((other) => groundOf(other) === color && isTouching(box, boxes.get(other) as DOMRect));
    const ground = isOneGround ? color : groundBehind(section);
    if (drawsGround(getComputedStyle(section), ground) || hasLayer(section)) return [];
    const [top, bottom] = (['top', 'bottom'] as const).map((edge) => carriedAt(section, { edge, ground })) as [
      number,
      number,
    ];

    return top || bottom ? [{ id: section.getAttribute('data-section') ?? '', top, bottom }] : [];
  });
};
