import { Component, effect, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalHostElementDimensions } from '../index';
import { useScenario } from './harness';

@Component({ selector: 'et-scenario-measured-cell', template: '', styles: ':host { display: block; }' })
class ScenarioMeasuredCellComponent {
  index = input.required<number>();
  dimensions = signalHostElementDimensions();
  resizes = 0;

  constructor() {
    effect(() => {
      this.dimensions();
      this.resizes++;
    });
  }
}

@Component({
  selector: 'et-scenario-measured-grid',
  imports: [ScenarioMeasuredCellComponent],
  template: '@for (index of cells; track index) { <et-scenario-measured-cell [index]="index" /> }',
})
class ScenarioMeasuredGridComponent {
  cells = Array.from({ length: 40 }, (_, index) => index);
}

const installFakeResizeObserver = () => {
  const globals = globalThis as { ResizeObserver?: typeof ResizeObserver };
  const original = globals.ResizeObserver;
  const observed = new Map<Element, FakeResizeObserver>();
  let created = 0;

  class FakeResizeObserver {
    constructor(readonly callback: ResizeObserverCallback) {
      created++;
    }
    observe(target: Element) {
      observed.set(target, this);
    }
    unobserve(target: Element) {
      observed.delete(target);
    }
    disconnect() {
      for (const [target, observer] of observed) if (observer === this) observed.delete(target);
    }
  }

  globals.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

  return {
    created: () => created,
    observedCount: () => observed.size,
    resizeAll: () => {
      const batches = new Map<FakeResizeObserver, ResizeObserverEntry[]>();
      for (const [target, observer] of observed) {
        batches.set(observer, [...(batches.get(observer) ?? []), { target } as ResizeObserverEntry]);
      }
      for (const [observer, entries] of batches) observer.callback(entries, observer as unknown as ResizeObserver);
    },
    restore: () => {
      if (original) globals.ResizeObserver = original;
      else delete globals.ResizeObserver;
    },
  };
};

describe('element dimensions layout reads scenario', () => {
  let resizeObserver: ReturnType<typeof installFakeResizeObserver>;

  beforeEach(() => (resizeObserver = installFakeResizeObserver()));
  afterEach(() => {
    resizeObserver.restore();
    vi.restoreAllMocks();
  });

  const scenario = useScenario();

  it('reads no layout per cell on create and measures every cell in one observer batch', () => {
    const s = scenario();
    const clientWidthReads = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(120);

    const fixture = TestBed.createComponent(ScenarioMeasuredGridComponent);
    s.flush();

    const cells = fixture.debugElement
      .queryAll((node) => node.componentInstance instanceof ScenarioMeasuredCellComponent)
      .map((node) => node.componentInstance as ScenarioMeasuredCellComponent);

    expect(cells).toHaveLength(40);
    expect(clientWidthReads).not.toHaveBeenCalled();
    expect(resizeObserver.created()).toBe(1);
    expect(resizeObserver.observedCount()).toBe(40);

    const resizesBefore = cells.map((cell) => cell.resizes);

    resizeObserver.resizeAll();
    s.flush();

    expect(clientWidthReads).toHaveBeenCalledTimes(40);
    expect(cells.every((cell) => cell.dimensions().client?.width === 120)).toBe(true);
    expect(cells.every((cell, index) => cell.resizes > (resizesBefore[index] ?? 0))).toBe(true);

    fixture.destroy();

    expect(resizeObserver.observedCount()).toBe(0);
  });
});
