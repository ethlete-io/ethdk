import { afterNextRender, Component, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalElementDimensions, signalElementScrollState } from '../index';
import { useScenario } from './harness';

type Phase = 'change-detection' | 'read-phase' | 'resize-callback';

const currentPhase = (inResizeCallback: boolean): Phase => {
  if (inResizeCallback) return 'resize-callback';

  return new Error().stack?.includes('AfterRenderImpl') ? 'read-phase' : 'change-detection';
};

const layoutProperties = [
  'clientWidth',
  'clientHeight',
  'scrollWidth',
  'scrollHeight',
  'offsetWidth',
  'offsetHeight',
] as const;

@Component({
  selector: 'et-scenario-measured',
  template: ` <div #box>{{ label() }} {{ dimensions().client?.width }} {{ scrollState().canScrollVertically }}</div> `,
})
class MeasuredComponent {
  label = signal('a');
  box = viewChild.required<ElementRef<HTMLElement>>('box');
  dimensions = signalElementDimensions(this.box);
  scrollState = signalElementScrollState(this.box);
  inResizeCallback = false;
  firstRendered: () => void = () => undefined;

  constructor() {
    afterNextRender(() => this.firstRendered());
  }
}

const installFakeResizeObserver = () => {
  const globals = globalThis as { ResizeObserver?: typeof ResizeObserver };
  const original = globals.ResizeObserver;
  const callbacks = new Map<ResizeObserver, { callback: ResizeObserverCallback; targets: Set<Element> }>();

  class FakeResizeObserver {
    private readonly entry: { callback: ResizeObserverCallback; targets: Set<Element> };
    constructor(callback: ResizeObserverCallback) {
      this.entry = { callback, targets: new Set() };
      callbacks.set(this as unknown as ResizeObserver, this.entry);
    }
    observe(target: Element) {
      this.entry.targets.add(target);
    }
    unobserve(target: Element) {
      this.entry.targets.delete(target);
    }
    disconnect() {
      this.entry.targets.clear();
    }
  }

  globals.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

  return {
    resize: (target: Element) => {
      for (const { callback, targets } of callbacks.values()) {
        if (targets.has(target)) callback([{ target } as ResizeObserverEntry], {} as ResizeObserver);
      }
    },
    restore: () => {
      if (original) globals.ResizeObserver = original;
      else delete globals.ResizeObserver;
    },
  };
};

describe('scenario: element measurements read layout only in the read phase', () => {
  const scenario = useScenario();

  it('keeps layout reads out of change detection after the first render and still updates', () => {
    const s = scenario();
    const resizeObserver = installFakeResizeObserver();

    try {
      const fixture = TestBed.createComponent(MeasuredComponent);
      const host = fixture.componentInstance;
      const box = host.box().nativeElement;

      const sizes = { clientWidth: 100, clientHeight: 50, scrollWidth: 100, scrollHeight: 50 };
      const reads: { property: string; phase: Phase }[] = [];

      for (const property of layoutProperties) {
        Object.defineProperty(box, property, {
          configurable: true,
          get: () => {
            reads.push({ property, phase: currentPhase(host.inResizeCallback) });

            return sizes[property as keyof typeof sizes] ?? 0;
          },
        });
      }

      const getBoundingClientRect = box.getBoundingClientRect.bind(box);
      box.getBoundingClientRect = () => {
        reads.push({ property: 'getBoundingClientRect', phase: currentPhase(host.inResizeCallback) });

        return getBoundingClientRect();
      };

      const render = () => fixture.detectChanges();

      host.firstRendered = () => (reads.length = 0);
      render();
      s.flush();
      render();
      s.flush();

      expect(host.dimensions().client).toEqual({ width: 100, height: 50 });
      expect(host.scrollState().canScrollVertically).toBe(false);

      sizes.clientWidth = 240;
      sizes.scrollHeight = 400;
      host.label.set('b');
      host.inResizeCallback = true;
      resizeObserver.resize(box);
      host.inResizeCallback = false;
      s.flush();
      render();
      s.flush();

      expect(reads.filter((read) => read.phase === 'change-detection')).toEqual([]);
      expect(reads.filter((read) => read.phase === 'read-phase').map((read) => read.property)).toContain(
        'scrollHeight',
      );
      expect(host.dimensions().client?.width).toBe(240);
      expect(host.scrollState().canScrollVertically).toBe(true);
    } finally {
      resizeObserver.restore();
    }
  });
});
