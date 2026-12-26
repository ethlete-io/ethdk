import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAutoScroller, findScrollableAncestor } from './auto-scroll';

describe('auto-scroll', () => {
  afterEach(() => vi.restoreAllMocks());

  it('scrolls the nearest scroll container while a drag nears its edge', () => {
    const frames: FrameRequestCallback[] = [];

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    const runFrame = () => frames.splice(0).forEach((callback) => callback(0));

    const container = document.createElement('div');
    const handle = document.createElement('div');

    container.style.overflowY = 'auto';
    container.appendChild(handle);
    document.body.appendChild(container);

    Object.defineProperties(container, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 1000 },
    });
    container.getBoundingClientRect = () => ({ top: 0, bottom: 200, left: 0, right: 300 }) as DOMRect;

    const scrollBy = vi.fn();

    container.scrollBy = scrollBy as typeof container.scrollBy;

    expect(findScrollableAncestor(handle)).toBe(container);
    expect(findScrollableAncestor(container)).toBeNull();

    const scroller = createAutoScroller({ document, getScrollElement: () => findScrollableAncestor(handle) });

    scroller.start({ clientX: 150, clientY: 100 });
    runFrame();
    expect(scrollBy).not.toHaveBeenCalled();

    scroller.update({ clientX: 150, clientY: 196 });
    runFrame();
    expect(scrollBy).toHaveBeenLastCalledWith(0, expect.any(Number));
    expect(scrollBy.mock.lastCall?.[1]).toBeGreaterThan(0);

    scroller.stop();
    runFrame();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    container.remove();
  });
});
