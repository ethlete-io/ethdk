import { Component, getDebugNode, signal, Type, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import {
  CAROUSEL_IMPORTS,
  FormFieldComponent,
  INPUT_IMPORTS,
  InputPrefixDirective,
  LabelDirective,
  SCROLLABLE_IMPORTS,
  ScrollableDirective,
} from '../index';
import { TEST_COLOR_THEMES } from '../lib/testing/color-themes';
import { fakeIntersectionObserver, fakeLayout, stackedChildren } from '../lib/testing/fake-layout';
import '../test-helpers';
import { useScenario } from './harness';

let rowCount = 0;

@Component({
  selector: 'et-scenario-field-rows',
  imports: [INPUT_IMPORTS, FormFieldComponent, LabelDirective, InputPrefixDirective],
  template: `
    @for (row of rows; track row) {
      <et-form-field>
        <et-label>Row {{ row }}</et-label>
        <span etInputPrefix>@</span>
        <et-input />
      </et-form-field>
    }
  `,
})
class FieldRowsComponent {
  rows = Array.from({ length: rowCount }, (_, index) => index);
}

@Component({
  selector: 'et-scenario-track-rows',
  imports: [SCROLLABLE_IMPORTS],
  template: `
    @for (row of rows; track row) {
      <et-scrollable><div>One</div></et-scrollable>
    }
  `,
})
class TrackRowsComponent {
  rows = Array.from({ length: rowCount }, (_, index) => index);
}

const ITEM = 100;
const VIEWPORT = 300;
const GAP_STYLES = '.et-scrollable-container { gap: 100px; }';

@Component({
  selector: 'et-scenario-gap-track',
  imports: [SCROLLABLE_IMPORTS],
  styles: GAP_STYLES,
  encapsulation: ViewEncapsulation.None,
  template: `
    <et-scrollable>
      @for (item of items(); track item) {
        <div class="item">{{ item }}</div>
      }
    </et-scrollable>
  `,
})
class GapTrackComponent {
  items = signal([1, 2, 3, 4, 5, 6]);
}

@Component({
  selector: 'et-scenario-gap-carousel',
  imports: [CAROUSEL_IMPORTS],
  styles: GAP_STYLES,
  encapsulation: ViewEncapsulation.None,
  template: `
    <et-carousel [loop]="true" itemSize="auto">
      <ng-template [etCarouselSlide]="slides" let-slide>{{ slide }}</ng-template>
    </et-carousel>
  `,
})
class GapCarouselComponent {
  slides = [1, 2, 3, 4, 5, 6];
}

const layOutTrack = (item: string) => {
  fakeLayout([stackedChildren(item, ITEM), { match: '.et-scrollable-container', clientWidth: VIEWPORT }]);
};

const placeTrackAt = (offset: number) => {
  const patch = (name: 'scrollLeft' | 'scrollWidth', get: (track: Element) => number) => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, name);

    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      set: () => undefined,
      get(this: Element) {
        return this.matches('.et-scrollable-container') ? get(this) : 0;
      },
    });
    onTestFinished(() => {
      if (original) Object.defineProperty(Element.prototype, name, original);
    });
  };

  patch('scrollLeft', () => offset);
  patch('scrollWidth', (track) => Math.max(VIEWPORT, track.querySelectorAll('.item').length * ITEM));
};

const countForcedLayouts = () => {
  let isDirty = false;
  let layouts = 0;
  const spies = [
    ...(['insertBefore', 'appendChild'] as const).map((name) => [Node.prototype, name] as const),
    ...(['setAttribute', 'removeAttribute'] as const).map((name) => [Element.prototype, name] as const),
    [CSSStyleDeclaration.prototype, 'setProperty'] as const,
    [DOMTokenList.prototype, 'add'] as const,
  ].map(([holder, name]) => {
    const write = Reflect.get(holder, name) as (...args: unknown[]) => unknown;

    return vi
      .spyOn(holder as unknown as Record<string, (...args: unknown[]) => unknown>, name)
      .mockImplementation(function (this: unknown, ...args: unknown[]) {
        isDirty = true;

        return write.apply(this, args);
      });
  });
  const read = <T>(value: T) => {
    if (isDirty) layouts++;
    isDirty = false;

    return value;
  };
  spies.push(
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => read(0)) as never,
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => read(0)) as never,
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => read(24)) as never,
  );

  return () => {
    spies.forEach((spy) => spy.mockRestore());

    return layouts;
  };
};

describe('layout reads on create scenario', () => {
  const scenario = useScenario({ providers: [provideColorThemesWithTailwind4(TEST_COLOR_THEMES)] });

  const layoutsOf = (type: Type<unknown>, count: number) => {
    rowCount = count;
    const stop = countForcedLayouts();
    const fixture = TestBed.createComponent(type);

    TestBed.tick();

    return { layouts: stop(), host: fixture.nativeElement as HTMLElement };
  };

  it('forces no layout per form field and knows the prefix width in the first render', () => {
    scenario();
    layoutsOf(FieldRowsComponent, 1);

    const { layouts, host } = layoutsOf(FieldRowsComponent, 10);
    const field = host.querySelector<HTMLElement>('et-form-field');

    expect(layouts).toBeLessThan(10);
    expect(field?.style.getPropertyValue('--_et-form-field-prefix-offset')).toContain('24px');
  });

  it('forces no layout per scrollable', () => {
    scenario();
    layoutsOf(TrackRowsComponent, 1);

    expect(layoutsOf(TrackRowsComponent, 10).layouts).toBeLessThan(10);
  });

  it('knows the gap of a scrollable in the first render', () => {
    scenario();
    layOutTrack('.item');

    const host = TestBed.createComponent(GapTrackComponent).nativeElement as HTMLElement;
    TestBed.tick();

    expect(host.querySelector<HTMLElement>('et-scrollable')?.style.getPropertyValue('--item-gap')).toBe('100px');
  });

  it('counts the gap into the slides a looping carousel clones in the first render', () => {
    const s = scenario();
    layOutTrack('.et-carousel-item');

    const host = TestBed.createComponent(GapCarouselComponent).nativeElement as HTMLElement;
    TestBed.tick();

    const clonesPerSide = 3;

    expect(host.querySelectorAll('.et-carousel-item[data-clone]')).toHaveLength(2 * clonesPerSide);
    s.frame(3);
  });

  const edgesOf = (host: HTMLElement) => {
    const scrollable = host.querySelector('et-scrollable') as HTMLElement;
    const directive = getDebugNode(scrollable)?.injector.get(ScrollableDirective);

    return { start: directive?.isAtStart(), end: directive?.isAtEnd() };
  };

  const sentinelsOf = (host: HTMLElement) => {
    const children = Array.from(host.querySelector('.et-scrollable-container')?.children ?? []);

    return { start: children.at(0), end: children.at(-1) };
  };

  it('knows the edges of a track that is already scrolled when it appears', () => {
    scenario();
    const observer = fakeIntersectionObserver();
    layOutTrack('.item');
    placeTrackAt(VIEWPORT);

    const host = TestBed.createComponent(GapTrackComponent).nativeElement as HTMLElement;
    TestBed.tick();
    observer.fire(sentinelsOf(host).start, { isIntersecting: false });
    observer.fire(sentinelsOf(host).end);
    TestBed.tick();

    expect(edgesOf(host)).toEqual({ start: false, end: true });
  });

  it('knows the edges of a track that gets its content later', () => {
    scenario();
    const observer = fakeIntersectionObserver();
    layOutTrack('.item');
    placeTrackAt(0);

    const fixture = TestBed.createComponent(GapTrackComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.items.set([]);
    TestBed.tick();
    observer.fire(sentinelsOf(host).start);
    observer.fire(sentinelsOf(host).end);
    TestBed.tick();
    expect(edgesOf(host)).toEqual({ start: true, end: true });

    fixture.componentInstance.items.set([1, 2, 3, 4, 5, 6]);
    TestBed.tick();
    observer.fire(sentinelsOf(host).end, { isIntersecting: false });
    TestBed.tick();

    expect(edgesOf(host)).toEqual({ start: true, end: false });
  });
});
