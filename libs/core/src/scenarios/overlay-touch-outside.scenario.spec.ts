import { Component } from '@angular/core';
import {
  anchoredOverlayPosition,
  AnimatedLifecycleDirective,
  injectOverlayRuntime,
  OverlayRuntimeCloseEvent,
  OverlayRuntimeMountConfig,
  OverlayRuntimeRef,
} from '../index';
import { Scenario, useScenario } from './harness';

@Component({
  selector: 'et-scenario-touch-outside',
  template: '<button type="button">inside</button>',
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioTouchComponent {}

const pointer = (type: string, target: Element, pointerType: string) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType }));

const click = (target: Element) => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  target.dispatchEvent(event);

  return event;
};

const mount = async (s: Scenario, config: Partial<OverlayRuntimeMountConfig<ScenarioTouchComponent>> = {}) => {
  const ref = s.run(() =>
    injectOverlayRuntime().mount({
      id: 'touch-outside',
      component: ScenarioTouchComponent,
      autoFocus: false,
      closeOnOutsidePointer: true,
      ...config,
    }),
  );

  await s.settle();
  s.flush();
  await s.settle();
  expect(ref.state()).toBe('mounted');

  return ref;
};

const closedSources = (ref: OverlayRuntimeRef) => {
  const closed: OverlayRuntimeCloseEvent<unknown>[] = [];

  ref.afterClosed().subscribe((event) => closed.push(event));

  return closed;
};

describe('a touch press outside an overlay', () => {
  const scenario = useScenario();

  beforeEach(() => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1024);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(768);
  });

  afterEach(() => vi.restoreAllMocks());

  it('keeps the overlay open when the press ends without a click (iOS edge back-swipe)', async () => {
    const s = scenario();
    const ref = await mount(s);
    const closed = closedSources(ref);
    const backdrop = ref.elements.rootElement.querySelector('.et-overlay-runtime-backdrop')!;

    pointer('pointerdown', backdrop, 'touch');
    pointer('pointerup', backdrop, 'touch');
    s.flush();

    expect(ref.state()).toBe('mounted');
    expect(closed).toEqual([]);
  });

  it('closes on the click of a tap', async () => {
    const s = scenario();
    const ref = await mount(s);
    const closed = closedSources(ref);
    const backdrop = ref.elements.rootElement.querySelector('.et-overlay-runtime-backdrop')!;

    pointer('pointerdown', backdrop, 'touch');
    pointer('pointerup', backdrop, 'touch');
    click(backdrop);
    s.flush();

    expect(closed.map((event) => event.source)).toEqual(['outside-pointer']);
  });

  it('closes on the tap that follows a swipe which produced no click', async () => {
    const s = scenario();
    const ref = await mount(s);
    const closed = closedSources(ref);
    const backdrop = ref.elements.rootElement.querySelector('.et-overlay-runtime-backdrop')!;

    pointer('pointerdown', backdrop, 'touch');
    pointer('pointerup', backdrop, 'touch');
    pointer('pointerdown', backdrop, 'touch');
    pointer('pointerup', backdrop, 'touch');
    click(backdrop);
    s.flush();

    expect(closed.map((event) => event.source)).toEqual(['outside-pointer']);
  });

  it('still closes a mouse press on the pointerdown', async () => {
    const s = scenario();
    const ref = await mount(s);
    const closed = closedSources(ref);
    const backdrop = ref.elements.rootElement.querySelector('.et-overlay-runtime-backdrop')!;

    pointer('pointerdown', backdrop, 'mouse');
    s.flush();

    expect(closed.map((event) => event.source)).toEqual(['outside-pointer']);
  });

  describe('on the origin of an anchored overlay', () => {
    const mountAnchored = async (s: Scenario, origin: HTMLElement) =>
      mount(s, {
        modal: false,
        hasBackdrop: false,
        positionStrategy: anchoredOverlayPosition({ referenceElement: origin, placement: 'bottom-start' }),
      });

    it('closes once and swallows the click of a toggle trigger', async () => {
      const s = scenario();
      const origin = document.createElement('button');
      document.body.appendChild(origin);
      const ref = await mountAnchored(s, origin);
      const closed = closedSources(ref);

      const toggle = vi.fn(() => (ref.state() === 'mounted' ? ref.close() : undefined));
      origin.addEventListener('click', toggle);

      pointer('pointerdown', origin, 'touch');
      pointer('pointerup', origin, 'touch');
      const clickEvent = click(origin);
      s.flush();

      expect(closed.map((event) => event.source)).toEqual(['outside-pointer']);
      expect(toggle).not.toHaveBeenCalled();
      expect(clickEvent.defaultPrevented).toBe(true);

      origin.remove();
    });

    it('closes once and does not reopen through an imperative open()', async () => {
      const s = scenario();
      const origin = document.createElement('button');
      document.body.appendChild(origin);
      const ref = await mountAnchored(s, origin);
      const closed = closedSources(ref);

      const open = vi.fn();
      origin.addEventListener('click', open);

      pointer('pointerdown', origin, 'touch');
      pointer('pointerup', origin, 'touch');
      click(origin);
      s.flush();

      expect(closed.map((event) => event.source)).toEqual(['outside-pointer']);
      expect(open).not.toHaveBeenCalled();

      origin.remove();
    });

    it('keeps the overlay open when a press on the origin ends without a click', async () => {
      const s = scenario();
      const origin = document.createElement('button');
      document.body.appendChild(origin);
      const ref = await mountAnchored(s, origin);

      pointer('pointerdown', origin, 'touch');
      pointer('pointerup', origin, 'touch');
      s.flush();

      expect(ref.state()).toBe('mounted');

      origin.remove();
    });
  });
});
