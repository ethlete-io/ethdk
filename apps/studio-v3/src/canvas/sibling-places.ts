/* eslint-disable ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them */
export type Point = { x: number; y: number };
type Place = { left: number; top: number; width: number; height: number };

const isInFlow = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement &&
  element.getClientRects().length > 0 &&
  !['absolute', 'fixed'].includes(getComputedStyle(element).position);

export const piecesIn = (parent: Element) => [...parent.children].filter(isInFlow);

/** The order of the pieces in one parent. A move keeps every other node where it is, also the comments Angular draws at. */
export const siblingOrder = (parent: HTMLElement, piece: HTMLElement) => {
  const home = piece.nextSibling;
  const scrolled = [piece, ...piece.querySelectorAll('*')]
    .filter(({ scrollLeft, scrollTop }) => scrollLeft || scrollTop)
    .map((element) => ({ element, left: element.scrollLeft, top: element.scrollTop }));
  const moveTo = (before: Node | null) => {
    if (piece.nextSibling === before) return;
    parent.moveBefore(piece, before);
    for (const { element, left, top } of scrolled) {
      if (element.scrollLeft !== left) element.scrollLeft = left;
      if (element.scrollTop !== top) element.scrollTop = top;
    }
  };
  const from = piecesIn(parent).indexOf(piece);
  const put = (index: number) => {
    if (index === from) return moveTo(home);
    const others = piecesIn(parent).filter((one) => one !== piece);
    moveTo(others[index] ?? others.at(-1)?.nextSibling ?? null);
  };

  return { from, put };
};

/** Lets the browser lay the piece out at every index once, relative to its parent, in px of the window at `zoom`. */
export const readPlaces = ({
  parent,
  piece,
  order,
}: {
  parent: HTMLElement;
  piece: HTMLElement;
  order: ReturnType<typeof siblingOrder>;
}): Place[] => {
  const places = piecesIn(parent).map((_, index) => {
    order.put(index);
    const around = parent.getBoundingClientRect();
    const { left, top, width, height } = piece.getBoundingClientRect();

    return { left: left - around.left, top: top - around.top, width, height };
  });
  order.put(order.from);

  return places;
};

/** The index whose place is nearest to where the pointer holds the piece; `grip` is the held point as a share of its size. */
export const nearestPlace = (
  places: readonly Place[],
  { pointer, grip, parent, zoomed }: { pointer: Point; grip: Point; parent: DOMRect; zoomed: number },
) => {
  const farOf = ({ left, top, width, height }: Place) =>
    Math.hypot(
      pointer.x - parent.left - (left + grip.x * width) * zoomed,
      pointer.y - parent.top - (top + grip.y * height) * zoomed,
    );

  const distances = places.map(farOf);
  const least = Math.min(...distances);

  return distances.findIndex((distance) => distance < least + 0.01);
};
