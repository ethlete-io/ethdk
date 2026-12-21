import { Component } from '@angular/core';
import { injectOverlayRuntime, isInsideOverlayContainer } from '../index';
import { Scenario, useScenario } from './harness';

@Component({ selector: 'et-scenario-container-dialog', template: '<p>content</p>' })
class ScenarioContainerDialogComponent {}

const rootsIn = (parent: HTMLElement) => parent.querySelectorAll('.et-overlay-runtime-root');

const mount = (s: Scenario, container?: HTMLElement) => {
  const ref = s.run(() =>
    injectOverlayRuntime().mount({
      id: 'container-dialog',
      component: ScenarioContainerDialogComponent,
      autoFocus: false,
      container,
    }),
  );

  s.flush();
  expect(ref.state()).toBe('mounted');

  return ref;
};

describe('overlay container scenarios', () => {
  const scenario = useScenario();

  it('mounts the root inside the container and removes it after close', () => {
    const s = scenario();
    const container = document.createElement('div');
    const outside = document.createElement('div');

    document.body.append(container, outside);

    const ref = mount(s, container);

    expect(rootsIn(container).length).toBe(1);
    expect(rootsIn(document.body).length).toBe(1);
    expect(isInsideOverlayContainer(ref.elements.paneElement)).toBe(true);
    expect(isInsideOverlayContainer(outside)).toBe(false);

    ref.close('done');
    s.flush();

    expect(ref.state()).toBe('closed');
    expect(rootsIn(document.body).length).toBe(0);

    container.remove();
    outside.remove();
  });

  it('treats an overlay on the body as outside any container', () => {
    const s = scenario();
    const ref = mount(s);

    expect(isInsideOverlayContainer(ref.elements.paneElement)).toBe(false);

    ref.close('done');
    s.flush();
  });
});
