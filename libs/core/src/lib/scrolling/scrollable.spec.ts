import { elementCanScroll, getElementScrollCoordinates, isElementVisible, scrollToElement } from './scrollable';

const rect = (left: number, top: number, width: number, height: number): DOMRect => ({
  bottom: top + height,
  height,
  left,
  right: left + width,
  top,
  width,
  x: left,
  y: top,
  toJSON: () => ({}),
});

const elementWithLayout = ({
  clientHeight,
  clientWidth,
  height = clientHeight,
  left = 0,
  scrollHeight,
  scrollLeft = 0,
  scrollTop = 0,
  scrollWidth,
  top = 0,
  width = clientWidth,
}: {
  clientHeight: number;
  clientWidth: number;
  height?: number;
  left?: number;
  scrollHeight: number;
  scrollLeft?: number;
  scrollTop?: number;
  scrollWidth: number;
  top?: number;
  width?: number;
}) => {
  const element = document.createElement('div');

  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: clientHeight },
    clientWidth: { configurable: true, value: clientWidth },
    scrollHeight: { configurable: true, value: scrollHeight },
    scrollLeft: { configurable: true, value: scrollLeft },
    scrollTop: { configurable: true, value: scrollTop },
    scrollWidth: { configurable: true, value: scrollWidth },
  });
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(rect(left, top, width, height));

  return element;
};

describe('elementCanScroll', () => {
  it('checks each axis independently', () => {
    const horizontal = elementWithLayout({ clientHeight: 100, clientWidth: 100, scrollHeight: 100, scrollWidth: 200 });
    const vertical = elementWithLayout({ clientHeight: 100, clientWidth: 100, scrollHeight: 200, scrollWidth: 100 });

    expect(elementCanScroll(horizontal)).toBe(true);
    expect(elementCanScroll(horizontal, 'x')).toBe(true);
    expect(elementCanScroll(horizontal, 'y')).toBe(false);
    expect(elementCanScroll(vertical, 'x')).toBe(false);
    expect(elementCanScroll(vertical, 'y')).toBe(true);
  });

  it('returns false for a non-scrollable or absent element', () => {
    const element = elementWithLayout({ clientHeight: 100, clientWidth: 100, scrollHeight: 100, scrollWidth: 100 });

    expect(elementCanScroll(element)).toBe(false);
    expect(elementCanScroll(null, 'x')).toBe(false);
  });
});

describe('isElementVisible', () => {
  it('returns no result without an element', () => {
    expect(isElementVisible({ element: null })).toBeNull();
  });

  it('reports a fully visible element', () => {
    const container = document.createElement('div');
    const element = document.createElement('div');
    const containerRect = rect(10, 20, 100, 80);
    const elementRect = rect(30, 40, 20, 10);

    expect(isElementVisible({ container, containerRect, element, elementRect })).toMatchObject({
      block: true,
      blockIntersection: 1,
      inline: true,
      inlineIntersection: 1,
      intersectionRatio: 1,
      isIntersecting: true,
    });
  });

  it('calculates partial intersection on both axes', () => {
    const container = document.createElement('div');
    const element = document.createElement('div');
    const containerRect = rect(0, 0, 100, 100);
    const elementRect = rect(80, 75, 40, 50);

    expect(isElementVisible({ container, containerRect, element, elementRect })).toMatchObject({
      block: false,
      blockIntersection: 0.5,
      inline: false,
      inlineIntersection: 0.5,
      intersectionRatio: 0.25,
      isIntersecting: true,
    });
  });

  it('clamps a non-intersecting element to zero', () => {
    const container = document.createElement('div');
    const element = document.createElement('div');

    expect(
      isElementVisible({
        container,
        containerRect: rect(0, 0, 100, 100),
        element,
        elementRect: rect(120, 120, 20, 20),
      }),
    ).toMatchObject({
      blockIntersection: 0,
      inlineIntersection: 0,
      intersectionRatio: 0,
      isIntersecting: false,
    });
  });
});

describe('getElementScrollCoordinates', () => {
  const createPair = () => ({
    container: elementWithLayout({
      clientHeight: 100,
      clientWidth: 200,
      height: 100,
      left: 20,
      scrollHeight: 500,
      scrollLeft: 30,
      scrollTop: 40,
      scrollWidth: 600,
      top: 10,
      width: 200,
    }),
    element: elementWithLayout({
      clientHeight: 40,
      clientWidth: 60,
      height: 40,
      left: 270,
      scrollHeight: 40,
      scrollWidth: 60,
      top: 160,
      width: 60,
    }),
  });

  describe('under an ancestor transform that scales the track', () => {
    const scaledPair = (scale: number) => {
      const container = elementWithLayout({
        clientHeight: 100,
        clientWidth: 200,
        height: 100 * scale,
        scrollHeight: 100,
        scrollLeft: 400,
        scrollWidth: 1000,
        width: 200 * scale,
      });
      Object.defineProperties(container, {
        offsetHeight: { configurable: true, value: 100 },
        offsetWidth: { configurable: true, value: 200 },
      });

      const element = elementWithLayout({
        clientHeight: 100,
        clientWidth: 200,
        height: 100 * scale,
        left: 200 * scale,
        scrollHeight: 100,
        scrollWidth: 200,
        width: 200 * scale,
      });

      return { container, element };
    };

    it.each([0.5, 0.7, 2])('measures the distance to the element in scroll pixels at scale %s', (scale) => {
      expect(getElementScrollCoordinates({ ...scaledPair(scale), origin: 'start' })).toMatchObject({ left: 600 });
    });

    it('aligns the element to the end edge in scroll pixels', () => {
      const { container, element } = scaledPair(0.5);

      expect(getElementScrollCoordinates({ container, element, origin: 'end' })).toMatchObject({ left: 600 });
    });
  });

  it('returns empty coordinates when scrolling is unavailable', () => {
    const element = document.createElement('div');

    expect(getElementScrollCoordinates({ element })).toEqual({
      behavior: 'smooth',
      left: undefined,
      top: undefined,
    });
  });

  it.each([
    ['start', 275, 183],
    ['center', 210, 160],
    ['end', 145, 137],
  ] as const)('aligns the element to the %s origin', (origin, left, top) => {
    const { container, element } = createPair();

    expect(
      getElementScrollCoordinates({
        behavior: 'auto',
        container,
        element,
        origin,
        scrollBlockMargin: 7,
        scrollInlineMargin: 5,
      }),
    ).toEqual({ behavior: 'auto', left, top });
  });

  it('leaves an already visible element at the current nearest coordinates', () => {
    const container = elementWithLayout({
      clientHeight: 100,
      clientWidth: 200,
      scrollHeight: 500,
      scrollLeft: 30,
      scrollTop: 40,
      scrollWidth: 600,
    });
    const element = elementWithLayout({
      clientHeight: 20,
      clientWidth: 20,
      left: 50,
      scrollHeight: 20,
      scrollWidth: 20,
      top: 50,
    });

    expect(getElementScrollCoordinates({ container, element })).toEqual({ behavior: 'smooth', left: 30, top: 40 });
  });

  describe('nearest origin at the container edges', () => {
    const container = () =>
      elementWithLayout({
        clientHeight: 100,
        clientWidth: 200,
        scrollHeight: 500,
        scrollLeft: 30,
        scrollTop: 40,
        scrollWidth: 600,
      });
    const item = (left: number, top: number) =>
      elementWithLayout({ clientHeight: 20, clientWidth: 20, left, scrollHeight: 20, scrollWidth: 20, top });

    it.each([
      ['right', 'inline', 200, 50, { left: 50 }],
      ['left', 'inline', -20, 50, { left: 10 }],
      ['bottom', 'block', 50, 100, { top: 60 }],
      ['top', 'block', 50, -20, { top: 20 }],
    ] as const)('scrolls an element that touches the %s edge from outside', (_, direction, left, top, expected) => {
      expect(
        getElementScrollCoordinates({ container: container(), direction, element: item(left, top) }),
      ).toMatchObject(expected);
    });

    it.each([
      ['top left', 0, 0],
      ['bottom right', 180, 80],
    ] as const)('leaves an element flush with the %s corner inside the container', (_, left, top) => {
      expect(getElementScrollCoordinates({ container: container(), element: item(left, top) })).toEqual({
        behavior: 'smooth',
        left: 30,
        top: 40,
      });
    });
  });

  describe('nearest origin in a two-axis container', () => {
    const container = () =>
      elementWithLayout({
        clientHeight: 100,
        clientWidth: 200,
        scrollHeight: 500,
        scrollLeft: 30,
        scrollTop: 40,
        scrollWidth: 600,
      });
    const item = (left: number, top: number) =>
      elementWithLayout({ clientHeight: 20, clientWidth: 20, left, scrollHeight: 20, scrollWidth: 20, top });

    it('keeps the inline axis when the element is only below the fold', () => {
      expect(getElementScrollCoordinates({ container: container(), element: item(50, 150) })).toEqual({
        behavior: 'smooth',
        left: 30,
        top: 110,
      });
    });

    it('keeps the block axis when the element is only beyond the right edge', () => {
      expect(getElementScrollCoordinates({ container: container(), element: item(300, 50) })).toEqual({
        behavior: 'smooth',
        left: 150,
        top: 40,
      });
    });

    it('aligns each axis to its own edge when the element is above and to the right', () => {
      expect(getElementScrollCoordinates({ container: container(), element: item(300, -50) })).toEqual({
        behavior: 'smooth',
        left: 150,
        top: -10,
      });
    });
  });

  it('uses the nearest clipped edge and respects the requested direction', () => {
    const { container, element } = createPair();

    expect(getElementScrollCoordinates({ container, direction: 'block', element, origin: 'nearest' })).toEqual({
      behavior: 'smooth',
      left: undefined,
      top: 130,
    });
  });
});

describe('scrollToElement', () => {
  it('scrolls the container with the calculated coordinates', () => {
    const container = elementWithLayout({
      clientHeight: 100,
      clientWidth: 100,
      scrollHeight: 200,
      scrollWidth: 200,
    });
    const element = elementWithLayout({
      clientHeight: 20,
      clientWidth: 20,
      left: 120,
      scrollHeight: 20,
      scrollWidth: 20,
      top: 130,
    });
    const scrollTo = vi.fn();
    container.scrollTo = scrollTo;

    scrollToElement({ behavior: 'auto', container, element, origin: 'start' });

    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'auto', left: 120, top: 130 });
  });
});
