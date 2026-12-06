import { AngularRenderer } from '@ethlete/core';
import { Subject } from 'rxjs';
import '../../../test-helpers';
import { OverlayRef } from '../overlay-ref';
import { enableDragToDismiss } from './overlay-drag-to-dismiss';
import { OverlayStrategyContext } from './overlay-strategy.types';
import { createSheetStrategy } from './sheet-strategy-hooks';

const renderer: AngularRenderer = {
  setStyle: (element: HTMLElement, styles: Record<string, string | null>) => {
    for (const [property, value] of Object.entries(styles)) {
      if (value === null) {
        element.style.removeProperty(property.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`));
      } else {
        element.style.setProperty(
          property.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`),
          value,
        );
      }
    }
  },
} as unknown as AngularRenderer;

const pointerEvent = (
  type: string,
  init: { clientX: number; clientY: number; target?: HTMLElement; movementY?: number },
) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX,
    clientY: init.clientY,
    button: 0,
  }) as MouseEvent & {
    pointerId: number;
    isPrimary: boolean;
    pointerType: string;
    movementX: number;
    movementY: number;
  };

  Object.defineProperties(event, {
    pointerId: { value: 1 },
    isPrimary: { value: true },
    pointerType: { value: 'touch' },
    movementX: { value: 0 },
    movementY: { value: init.movementY ?? 0 },
  });

  return event;
};

describe('overlay drag to dismiss', () => {
  let pane: HTMLElement;
  let afterClosed$: Subject<never>;
  let beforeClosed$: Subject<unknown>;
  let overlayRef: OverlayRef<object, unknown>;
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    pane = document.createElement('div');
    pane.style.height = '400px';
    Object.defineProperty(pane, 'offsetHeight', { configurable: true, value: 400 });
    pane.setPointerCapture = vi.fn();
    document.body.appendChild(pane);

    afterClosed$ = new Subject<never>();
    beforeClosed$ = new Subject<unknown>();
    close = vi.fn();
    overlayRef = {
      close,
      beforeClosed: () => beforeClosed$.asObservable(),
      afterClosed: () => afterClosed$.asObservable(),
    } as unknown as OverlayRef<object, unknown>;
  });

  afterEach(() => {
    afterClosed$.complete();
    pane.remove();
  });

  const attach = () =>
    enableDragToDismiss({
      element: pane,
      overlayRef,
      renderer,
      config: { direction: 'to-bottom' },
    });

  const dragDown = (from: HTMLElement, distance: number) => {
    from.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

    for (let travelled = 10; travelled <= distance; travelled += 10) {
      document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 100 + travelled }));
    }
  };

  const release = (distance: number) =>
    document.dispatchEvent(pointerEvent('pointerup', { clientX: 100, clientY: 100 + distance }));

  it('settles back and reports the veto when a close guard vetoes the dismiss', () => {
    vi.useFakeTimers();
    const onDismissVetoed = vi.fn();
    const ref = enableDragToDismiss({
      element: pane,
      overlayRef,
      renderer,
      config: { direction: 'to-bottom' },
      onDismissVetoed,
    });

    dragDown(pane, 200);
    release(200);

    expect(close).toHaveBeenCalledWith();
    expect(onDismissVetoed).toHaveBeenCalledTimes(1);
    expect(pane.style.transform).toBe('translateY(0px)');

    vi.runAllTimers();

    expect(pane.style.transform).toBe('');

    ref.unsubscribe();
    vi.useRealTimers();
  });

  it('drops the swipe momentum of a vetoed dismiss so a later close starts from rest', () => {
    vi.useFakeTimers();
    const strategy = createSheetStrategy({ dragToDismiss: { direction: 'to-bottom' } }, { renderer });
    const context = {
      containerEl: pane,
      overlayRef,
      lifecycle: { enter: vi.fn(), leave: vi.fn() },
    } as unknown as OverlayStrategyContext;

    strategy.onAfterEnter?.(context);

    pane.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

    for (let travelled = 20; travelled <= 200; travelled += 20) {
      vi.advanceTimersByTime(10);
      document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 100 + travelled, movementY: 20 }));
    }

    release(200);
    vi.runAllTimers();
    strategy.onBeforeLeave?.(context);

    expect(pane.style.transitionTimingFunction).toMatch(/^linear\(/);
    expect(pane.style.transitionDelay).toBe('');

    vi.useRealTimers();
  });

  const flickDown = (to: number) => {
    pane.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

    for (let travelled = 20; travelled <= to; travelled += 20) {
      vi.advanceTimersByTime(10);
      document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 100 + travelled, movementY: 20 }));
    }

    release(to);
  };

  it('starts the exit of a dismissing swipe from the release, at the release speed', () => {
    vi.useFakeTimers();
    const strategy = createSheetStrategy({ dragToDismiss: { direction: 'to-bottom' } }, { renderer });
    let transformAtLeave = '';
    const context = {
      containerEl: pane,
      overlayRef,
      lifecycle: { enter: vi.fn(), leave: () => (transformAtLeave = pane.style.transform) },
    } as unknown as OverlayStrategyContext;

    close.mockImplementation(() => {
      beforeClosed$.next(undefined);
      strategy.onBeforeLeave?.(context);
    });
    strategy.onAfterEnter?.(context);

    flickDown(200);

    expect(transformAtLeave).toBe('translateY(200px)');
    expect(pane.style.transform).toBe('translateY(400px)');
    expect(pane.style.transitionTimingFunction).toMatch(/^linear\(/);
    expect(pane.style.transitionDelay).toBe('-16ms');

    strategy.onBeforeEnter?.(context);

    expect(pane.style.transform).toBe('');
    expect(pane.style.transitionTimingFunction).toBe('');

    vi.useRealTimers();
  });

  it('settles a flick toward the next snap point at the release speed', () => {
    vi.useFakeTimers();
    const ref = enableDragToDismiss({
      element: pane,
      overlayRef,
      renderer,
      config: { direction: 'to-bottom', snapPoints: [0.25] },
    });

    flickDown(60);

    expect(pane.style.transform).toBe('translateY(100px)');
    expect(pane.style.transition).toMatch(/linear\(/);

    ref.unsubscribe();
    vi.useRealTimers();
  });

  it('stretches against the docked edge with growing resistance instead of stopping at it', () => {
    const ref = attach();

    pane.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
    document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 120 }));
    document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 0 }));

    const near = parseFloat(pane.style.transform.replace('translateY(', ''));

    document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: -500 }));

    const far = parseFloat(pane.style.transform.replace('translateY(', ''));

    expect(near).toBeLessThan(0);
    expect(far).toBeLessThan(near);
    expect(far).toBeGreaterThan(-48);
    expect(far - near).toBeGreaterThan(-25);

    ref.unsubscribe();
  });

  it('fades the backdrop with the drag and hands it back to the stylesheet on dismiss', () => {
    const backdrop = document.createElement('div');

    close.mockImplementation(() => beforeClosed$.next(undefined));

    const ref = enableDragToDismiss({
      element: pane,
      overlayRef,
      renderer,
      config: { direction: 'to-bottom' },
      backdrop: () => backdrop,
    });

    dragDown(pane, 200);

    expect(backdrop.style.opacity).toBe('0.5');
    expect(backdrop.style.transition).toBe('none');

    release(200);

    expect(backdrop.style.opacity).toBe('');
    expect(backdrop.style.transition).toBe('');

    ref.unsubscribe();
  });

  it('lets a settle that a tap caught finish at its target', () => {
    vi.useFakeTimers();
    const ref = attach();

    pane.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

    for (let travelled = 20; travelled <= 100; travelled += 20) {
      vi.advanceTimersByTime(400);
      document.dispatchEvent(pointerEvent('pointermove', { clientX: 100, clientY: 100 + travelled, movementY: 20 }));
    }

    release(100);

    expect(close).not.toHaveBeenCalled();
    expect(pane.style.transition).toMatch(/linear\(/);

    pane.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

    expect(pane.style.transition).toBe('');

    release(0);

    expect(pane.style.transform).toBe('');

    ref.unsubscribe();
    vi.useRealTimers();
  });

  it('leaves the sheet at the drag offset when the dismiss starts the close', () => {
    const onDismissVetoed = vi.fn();

    close.mockImplementation(() => beforeClosed$.next(undefined));

    const ref = enableDragToDismiss({
      element: pane,
      overlayRef,
      renderer,
      config: { direction: 'to-bottom' },
      onDismissVetoed,
    });

    dragDown(pane, 200);
    release(200);

    expect(onDismissVetoed).not.toHaveBeenCalled();
    expect(pane.style.transform).toBe('translateY(200px)');

    ref.unsubscribe();
  });

  it('follows a drag started on the sheet itself', () => {
    const ref = attach();
    const content = document.createElement('div');
    pane.appendChild(content);

    dragDown(content, 60);

    expect(pane.style.transform).toBe('translateY(60px)');

    ref.unsubscribe();
  });

  it('leaves the sheet alone when the drag starts on a surface that took the dismiss axis', () => {
    const ref = attach();
    const area = document.createElement('div');
    area.style.touchAction = 'none';
    pane.appendChild(area);

    dragDown(area, 60);

    expect(pane.style.transform).toBe('');

    ref.unsubscribe();
  });

  it('leaves the sheet alone for a vertical slider, which takes the same axis as a bottom sheet', () => {
    const ref = attach();
    const track = document.createElement('div');
    track.style.touchAction = 'pan-x';
    pane.appendChild(track);

    dragDown(track, 60);

    expect(pane.style.transform).toBe('');

    ref.unsubscribe();
  });

  it('still follows a drag over a horizontal slider, which leaves the vertical axis free', () => {
    const ref = attach();
    const track = document.createElement('div');
    track.style.touchAction = 'pan-y';
    pane.appendChild(track);

    dragDown(track, 60);

    expect(pane.style.transform).toBe('translateY(60px)');

    ref.unsubscribe();
  });

  it('checks every element between the pointer and the sheet', () => {
    const ref = attach();
    const area = document.createElement('div');
    area.style.touchAction = 'none';
    const thumb = document.createElement('span');
    area.appendChild(thumb);
    pane.appendChild(area);

    dragDown(thumb, 60);

    expect(pane.style.transform).toBe('');

    ref.unsubscribe();
  });

  describe('in a right sheet over a tab group', () => {
    beforeEach(() => {
      Object.defineProperty(pane, 'offsetWidth', { configurable: true, value: 400 });
    });

    const scrollMetrics = (element: HTMLElement, metrics: Record<string, number>) => {
      for (const [property, value] of Object.entries(metrics)) {
        Object.defineProperty(element, property, { configurable: true, writable: true, value });
      }
    };

    const tabGroupInSheet = (scrollLeft: number) => {
      const scroller = document.createElement('div');
      scroller.className = 'et-scrollable-container et-tab-group__header';
      scroller.style.overflowX = 'auto';
      scrollMetrics(scroller, { scrollWidth: 627, clientWidth: 439, scrollLeft });

      const trigger = document.createElement('button');
      trigger.className = 'et-tab-group__trigger';
      scrollMetrics(trigger, { scrollWidth: 132, clientWidth: 124, scrollLeft: 0 });

      const content = document.createElement('span');
      content.className = 'et-tab-group__trigger-content';
      scrollMetrics(content, { scrollWidth: 140, clientWidth: 140, scrollLeft: 0 });

      const tabLabel = document.createElement('app-game-tab-label');
      const column = document.createElement('div');
      const label = document.createElement('p');
      label.textContent = 'Game 4';

      column.appendChild(label);
      tabLabel.appendChild(column);
      content.appendChild(tabLabel);
      trigger.appendChild(content);
      scroller.appendChild(trigger);
      pane.appendChild(scroller);

      return { scroller, content, label };
    };

    const attachRightSheet = () =>
      enableDragToDismiss({
        element: pane,
        overlayRef,
        renderer,
        config: { direction: 'to-right' },
      });

    const swipeRight = (from: HTMLElement, distance: number, onMove?: (travelled: number) => void) => {
      from.dispatchEvent(pointerEvent('pointerdown', { clientX: 100, clientY: 100 }));

      for (let travelled = 4; travelled <= distance; travelled += 4) {
        onMove?.(travelled);
        from.dispatchEvent(pointerEvent('pointermove', { clientX: 100 + travelled, clientY: 100 }));
      }

      from.dispatchEvent(pointerEvent('pointerup', { clientX: 100 + distance, clientY: 100 }));
    };

    it('scrolls the tabs back instead of closing when the swipe starts on a tab label', () => {
      const ref = attachRightSheet();
      const { label } = tabGroupInSheet(150);

      swipeRight(label, 200);

      expect(pane.style.transform).toBe('');
      expect(close).not.toHaveBeenCalled();

      ref.unsubscribe();
    });

    it('scrolls the tabs back instead of closing when the swipe starts in the gap beside a tab label', () => {
      const ref = attachRightSheet();
      const { content } = tabGroupInSheet(150);

      swipeRight(content, 200);

      expect(pane.style.transform).toBe('');
      expect(close).not.toHaveBeenCalled();

      ref.unsubscribe();
    });

    it('does not close when the native pan already moved the tabs to the start before the commit', () => {
      const ref = attachRightSheet();
      const { scroller } = tabGroupInSheet(6);

      swipeRight(scroller, 200, (travelled) => (scroller.scrollLeft = Math.max(0, 6 - travelled)));

      expect(pane.style.transform).toBe('');
      expect(close).not.toHaveBeenCalled();

      ref.unsubscribe();
    });

    it('closes when the tabs already sit at the start', () => {
      const ref = attachRightSheet();
      const { label } = tabGroupInSheet(0);

      swipeRight(label, 200);

      expect(close).toHaveBeenCalled();

      ref.unsubscribe();
    });

    it('ignores an element that overflows without being a scroll container', () => {
      const ref = attachRightSheet();
      const block = document.createElement('div');
      scrollMetrics(block, { scrollWidth: 900, clientWidth: 300, scrollLeft: 50 });
      pane.appendChild(block);

      swipeRight(block, 200);

      expect(close).toHaveBeenCalled();

      ref.unsubscribe();
    });
  });
});
