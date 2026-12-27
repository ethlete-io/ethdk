import { afterEveryRender, Component, ElementRef, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signalElementDimensions, signalElementMutations, signalElementScrollState } from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-required-dimensions',
  template: '<div #box></div>',
})
class ScenarioRequiredDimensionsComponent {
  box = viewChild.required<ElementRef<HTMLElement>>('box');
  dimensions = signalElementDimensions(this.box);
}

@Component({
  selector: 'et-scenario-mutations',
  template: '<div #list></div>',
})
class ScenarioMutationsComponent {
  list = viewChild.required<ElementRef<HTMLElement>>('list');
  mutations = signalElementMutations(this.list, { childList: true, attributes: true });
}

@Component({
  selector: 'et-scenario-scroll-state',
  template: '<div #body [class.can-scroll]="scrollState().canScroll"><button>Bold</button></div>',
})
class ScenarioScrollStateComponent {
  body = viewChild.required<ElementRef<HTMLElement>>('body');
  scrollState = signalElementScrollState(this.body);
  renders = 0;

  constructor() {
    afterEveryRender(() => this.renders++);
  }
}

describe('element observers scenario', () => {
  const scenario = useScenario();

  it('binds signalElementDimensions to a viewChild.required without reading it during construction', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ScenarioRequiredDimensionsComponent);

    s.flush();

    expect(fixture.componentInstance.dimensions().client).toEqual({ width: 0, height: 0 });

    fixture.destroy();
  });

  it('reports every record of a mutation batch', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ScenarioMutationsComponent);

    s.flush();

    expect(fixture.componentInstance.mutations()).toEqual([]);

    const list = fixture.componentInstance.list().nativeElement;
    list.appendChild(document.createElement('span'));
    list.appendChild(document.createElement('span'));
    list.setAttribute('data-count', '2');

    await s.settle();

    expect(fixture.componentInstance.mutations().map((record) => record.type)).toEqual([
      'childList',
      'childList',
      'attributes',
    ]);

    fixture.destroy();
  });

  it('renders for a scroll state change only, not for every attribute written inside the element', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(ScenarioScrollStateComponent);
    const app = fixture.componentInstance;

    s.appRef.attachView(fixture.componentRef.hostView);
    s.flush();
    await s.settle();

    const body = app.body().nativeElement;
    const button = body.firstElementChild as HTMLElement;
    const settled = app.renders;

    button.setAttribute('data-owned', '');
    await s.settle();

    expect(app.renders).toBe(settled);

    Object.defineProperties(body, {
      clientHeight: { configurable: true, value: 100 },
      scrollHeight: { configurable: true, value: 300 },
    });
    button.setAttribute('data-owned', 'tall');
    await s.settle();

    expect(app.renders).toBeGreaterThan(settled);
    expect(body.classList.contains('can-scroll')).toBe(true);

    fixture.destroy();
  });
});
