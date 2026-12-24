import { LocalRect } from './free-page-frame';

type MoveWatch = {
  root: HTMLElement;
  rectOf: (element: Element) => LocalRect | null;
  moved: () => void;
};

const SIDES = ['left', 'top', 'width', 'height'] as const;

const isSamePlace = (a: LocalRect | null, b: LocalRect | null) =>
  a === b || (!!a && !!b && SIDES.every((side) => Math.abs(a[side] - b[side]) < 0.1));

const marginsAround = (root: HTMLElement, { left, top, width, height }: LocalRect) =>
  [top, root.offsetWidth - left - width, root.offsetHeight - top - height, left]
    .map((side) => `${-Math.floor(side)}px`)
    .join(' ');

const watchMove = (element: Element, { root, rectOf, moved }: MoveWatch) => {
  const rect = rectOf(element);
  let observer: IntersectionObserver | null = null;
  const observe = (options: IntersectionObserverInit, first: (ratio: number) => void) => {
    let isFirst = true;
    observer?.disconnect();
    // eslint-disable-next-line ethlete/no-native-observers -- the margins and thresholds come from the element's own measured box and change with it
    observer = new IntersectionObserver(
      ([entry]) => {
        if (!isFirst || !isSamePlace(rectOf(element), rect)) {
          observer?.disconnect();
          moved();

          return;
        }
        isFirst = false;
        first(entry?.intersectionRatio ?? 0);
      },
      { root, ...options },
    );
    observer.observe(element);
  };
  const rootMargin = rect ? marginsAround(root, rect) : '0px';
  observe({ rootMargin }, (ratio) =>
    // A thing out of sight has no place it could leave: it reports when it comes into sight.
    observe(ratio ? { rootMargin, threshold: [ratio, Math.min(1, ratio + 0.005)] } : { threshold: 0 }, () => undefined),
  );

  return () => observer?.disconnect();
};

export const watchMoves = (elements: readonly Element[], watch: MoveWatch) => {
  const stops = elements.map((element) => watchMove(element, watch));

  return () => {
    for (const stop of stops) stop();
  };
};
