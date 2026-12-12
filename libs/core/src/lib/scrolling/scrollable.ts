import { clamp } from '../utils/math';

export const elementCanScroll = (element?: HTMLElement | null, direction?: 'x' | 'y') => {
  const el = element || (typeof document === 'undefined' ? null : document.documentElement);

  if (!el) {
    return false;
  }

  const { scrollHeight, clientHeight, scrollWidth, clientWidth } = el;

  if (direction === 'x') {
    return scrollWidth > clientWidth;
  } else if (direction === 'y') {
    return scrollHeight > clientHeight;
  }

  return scrollHeight > clientHeight || scrollWidth > clientWidth;
};

const createViewportRect = (): DOMRect => {
  const hasWindow = typeof window !== 'undefined';
  const width = hasWindow ? window.innerWidth : 0;
  const height = hasWindow ? window.innerHeight : 0;

  return {
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
};

export type IsElementVisibleOptions = {
  /**
   * The element to check if it is visible inside a container.
   */
  element?: HTMLElement | null;

  /**
   * The container to check if the element is visible inside.
   * If null or undefined, uses the viewport as the container.
   * @default null (viewport)
   */
  container?: HTMLElement | null;

  /**
   * The container's rect to check if the element is visible inside. Can be supplied to reduce the amount of DOM reads.
   * Only used when container is provided and not null.
   * @default container.getBoundingClientRect()
   */
  containerRect?: DOMRect | null;

  /**
   * The element's rect. Can be supplied to reduce the amount of DOM reads.
   * @default element.getBoundingClientRect()
   */
  elementRect?: DOMRect | null;
};

export type CurrentElementVisibility = {
  /**
   * Whether the element is visible in the inline direction.
   */
  inline: boolean;

  /**
   * Whether the element is visible in the block direction.
   */
  block: boolean;

  /**
   * The percentage of the element that is visible in the inline direction.
   */
  inlineIntersection: number;

  /**
   * The percentage of the element that is visible in the block direction.
   */
  blockIntersection: number;

  /**
   * Whether the element is intersecting the container.
   */
  isIntersecting: boolean;

  /**
   * The share of the element's area inside the container, like `IntersectionObserverEntry.intersectionRatio`.
   */
  intersectionRatio: number;

  /**
   * The element that is being checked for visibility.
   */
  element: HTMLElement;

  /**
   * The container's rect used for the calculation.
   */
  containerRect: DOMRect;

  /**
   * The element's rect used for the calculation.
   */
  elementRect: DOMRect;
};

// Display scaling makes a fully visible element report about 0.998; callers test `intersectionRatio !== 1`.
const snapFullRatio = (ratio: number) => (ratio >= 0.995 ? 1 : ratio);

export const isElementVisible = (options: IsElementVisibleOptions): CurrentElementVisibility | null => {
  const { container, element } = options;

  if (!element) {
    return null;
  }

  const elementRect = options.elementRect || element.getBoundingClientRect();
  const containerRect = container ? options.containerRect || container.getBoundingClientRect() : createViewportRect();

  const elLeft = elementRect.left;
  const elTop = elementRect.top;
  const elWidth = elementRect.width || 1;
  const elHeight = elementRect.height || 1;
  const elRight = elLeft + elWidth;
  const elBottom = elTop + elHeight;

  const conLeft = containerRect.left;
  const conTop = containerRect.top;
  const conRight = conLeft + containerRect.width;
  const conBottom = conTop + containerRect.height;

  const isElementInlineVisible = elLeft >= conLeft && elRight <= conRight;
  const isElementBlockVisible = elTop >= conTop && elBottom <= conBottom;

  const inlineIntersection = Math.min(elRight, conRight) - Math.max(elLeft, conLeft);
  const blockIntersection = Math.min(elBottom, conBottom) - Math.max(elTop, conTop);

  const inlineIntersectionPercentage = clamp(inlineIntersection / elWidth, 0, 1);
  const blockIntersectionPercentage = clamp(blockIntersection / elHeight, 0, 1);

  return {
    inline: isElementInlineVisible,
    block: isElementBlockVisible,
    inlineIntersection: inlineIntersectionPercentage,
    blockIntersection: blockIntersectionPercentage,
    isIntersecting: inlineIntersectionPercentage > 0 && blockIntersectionPercentage > 0,
    element,
    containerRect,
    elementRect,

    intersectionRatio: snapFullRatio(inlineIntersectionPercentage * blockIntersectionPercentage),
  };
};

const nearestAlignment = (elStart: number, elEnd: number, conStart: number, conEnd: number) => {
  const startOutside = elStart < conStart;
  const endOutside = elEnd > conEnd;
  const fits = elEnd - elStart <= conEnd - conStart;

  if (startOutside === endOutside) return null;
  if (startOutside === fits) return 'start';

  return 'end';
};

const SCALE_NOISE = 0.01;

/** How much an ancestor transform scales the element's box: rendered size over layout size, `1` when unscaled or unmeasurable. */
const renderedScale = (rendered: number, layout: number) => {
  const scale = rendered / layout;

  return Number.isFinite(scale) && scale > 0 && Math.abs(scale - 1) > SCALE_NOISE ? scale : 1;
};

export const getElementScrollCoordinates = (options: ScrollToElementOptions): ScrollToOptions => {
  const {
    container,
    element,
    direction,
    behavior = 'smooth',
    origin = 'nearest',
    scrollBlockMargin = 0,
    scrollInlineMargin = 0,
  } = options;

  if (
    !element ||
    !container ||
    (container.isConnected && !container.contains(element)) ||
    !elementCanScroll(container)
  ) {
    return {
      behavior,
      left: undefined,
      top: undefined,
    };
  }

  const elementRect = element.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();

  const { scrollLeft, scrollTop } = container;
  const scaleX = renderedScale(containerRect.width, container.offsetWidth);
  const scaleY = renderedScale(containerRect.height, container.offsetHeight);

  const elWidth = elementRect.width / scaleX;
  const elHeight = elementRect.height / scaleY;
  const elLeft = elementRect.left;
  const elTop = elementRect.top;
  const elRight = elementRect.right;
  const elBottom = elementRect.bottom;

  const conWidth = containerRect.width / scaleX;
  const conHeight = containerRect.height / scaleY;
  const conLeft = containerRect.left;
  const conTop = containerRect.top;
  const conRight = containerRect.right;
  const conBottom = containerRect.bottom;

  const shouldScrollLeft = direction === 'inline' || direction === 'both' || !direction;
  const shouldScrollTop = direction === 'block' || direction === 'both' || !direction;

  let scrollLeftTo = scrollLeft;
  let scrollTopTo = scrollTop;

  const relativeTop = (elTop - conTop) / scaleY;
  const relativeLeft = (elLeft - conLeft) / scaleX;

  const calculateInlineStart = () => (scrollLeftTo = scrollLeft + relativeLeft - scrollInlineMargin);
  const calculateBlockStart = () => (scrollTopTo = scrollTop + relativeTop - scrollBlockMargin);
  const calculateInlineEnd = () => (scrollLeftTo = scrollLeft + relativeLeft - conWidth + elWidth + scrollInlineMargin);
  const calculateBlockEnd = () => (scrollTopTo = scrollTop + relativeTop - conHeight + elHeight + scrollBlockMargin);

  const calculateScrollToStart = () => {
    calculateInlineStart();
    calculateBlockStart();
  };

  const calculateScrollToEnd = () => {
    calculateInlineEnd();
    calculateBlockEnd();
  };

  const calculateScrollToCenter = () => {
    scrollLeftTo = scrollLeft + relativeLeft - conWidth / 2 + elWidth / 2;
    scrollTopTo = scrollTop + relativeTop - conHeight / 2 + elHeight / 2;
  };

  const calculateScrollToNearest = () => {
    const inline = nearestAlignment(elLeft, elRight, conLeft, conRight);
    const block = nearestAlignment(elTop, elBottom, conTop, conBottom);

    if (inline === 'start') calculateInlineStart();
    else if (inline === 'end') calculateInlineEnd();

    if (block === 'start') calculateBlockStart();
    else if (block === 'end') calculateBlockEnd();
  };

  switch (origin) {
    case 'start':
      calculateScrollToStart();
      break;
    case 'end':
      calculateScrollToEnd();
      break;
    case 'center':
      calculateScrollToCenter();
      break;
    case 'nearest':
      calculateScrollToNearest();
      break;
  }

  return {
    behavior,
    left: shouldScrollLeft ? scrollLeftTo : undefined,
    top: shouldScrollTop ? scrollTopTo : undefined,
  };
};

export type ScrollToElementOptions = {
  /**
   * The element to scroll to.
   */
  element?: HTMLElement | null;

  /**
   * The scroll container to scroll to the element in.
   * Must be provided - cannot scroll the viewport programmatically with this function.
   */
  container?: HTMLElement | null;

  /**
   * The direction to scroll in.
   * @default 'both'
   */
  direction?: 'inline' | 'block' | 'both';

  /**
   * The origin of the element to scroll to.
   * @default 'nearest'
   */
  origin?: 'start' | 'end' | 'center' | 'nearest';

  /**
   * The scroll behavior.
   * @default 'smooth'
   */
  behavior?: ScrollBehavior;

  /**
   * The scroll inline-margin
   * @default 0
   */
  scrollInlineMargin?: number;

  /**
   * The scroll block-margin
   * @default 0
   */
  scrollBlockMargin?: number;
};

export const scrollToElement = (options: ScrollToElementOptions) => {
  options.container?.scrollTo(getElementScrollCoordinates(options));
};
