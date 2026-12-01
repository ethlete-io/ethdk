import { Subject } from 'rxjs';
import { OverlayRef } from '../../overlay-ref';
import { enableDragToDismiss } from './drag-to-dismiss';

const touchEvent = (type: string, clientX: number) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const touch = { clientX, clientY: 100 };

  Object.defineProperties(event, {
    touches: { value: type === 'touchend' ? [] : [touch] },
    targetTouches: { value: type === 'touchend' ? [] : [touch] },
    changedTouches: { value: [touch] },
  });

  return event;
};

const scrollMetrics = (element: HTMLElement, metrics: Record<string, number>) => {
  for (const [property, value] of Object.entries(metrics)) {
    Object.defineProperty(element, property, { configurable: true, writable: true, value });
  }
};

describe('cdk overlay drag to dismiss in a right sheet over a tab group', () => {
  let pane: HTMLElement;
  let afterClosed$: Subject<never>;
  let ref: { unsubscribe: () => void };

  const tabLabelInSheet = (scrollLeft: number) => {
    const scroller = document.createElement('div');
    scroller.style.overflowX = 'auto';
    scrollMetrics(scroller, { scrollWidth: 900, clientWidth: 300, scrollLeft });

    const trigger = document.createElement('div');
    trigger.setAttribute('role', 'tab');
    scrollMetrics(trigger, { scrollWidth: 116, clientWidth: 100, scrollLeft: 0 });

    const label = document.createElement('p');

    trigger.appendChild(label);
    scroller.appendChild(trigger);
    pane.appendChild(scroller);

    return label;
  };

  const swipeRight = (from: HTMLElement) => {
    from.dispatchEvent(touchEvent('touchstart', 100));

    const move = touchEvent('touchmove', 140);
    from.dispatchEvent(move);

    return move;
  };

  beforeEach(() => {
    pane = document.createElement('div');
    document.body.appendChild(pane);
    afterClosed$ = new Subject<never>();
    ref = enableDragToDismiss({
      element: pane,
      overlayRef: { afterClosed: () => afterClosed$.asObservable(), close: vi.fn() } as unknown as OverlayRef<
        unknown,
        unknown
      >,
      config: { direction: 'to-right' },
    });
  });

  afterEach(() => {
    ref.unsubscribe();
    afterClosed$.complete();
    pane.remove();
  });

  it('leaves the swipe to the tabs when they can scroll back', () => {
    const move = swipeRight(tabLabelInSheet(200));

    expect(move.defaultPrevented).toBe(false);
  });

  it('drags the sheet when the tabs already sit at the start', () => {
    const move = swipeRight(tabLabelInSheet(0));

    expect(move.defaultPrevented).toBe(true);
  });
});
