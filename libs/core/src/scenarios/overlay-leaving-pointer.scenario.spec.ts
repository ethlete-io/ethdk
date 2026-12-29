import { Component } from '@angular/core';
import { AnimatedLifecycleDirective, injectOverlayRuntime, OverlayRuntimeRef } from '../index';
import { Scenario, useScenario } from './harness';

@Component({
  selector: 'et-scenario-leaving-popup',
  template: '<div><button [style.pointer-events]="\'auto\'" type="button">inside</button></div>',
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioLeavingPopupComponent {}

const open = (s: Scenario, options: { modal: boolean; hasBackdrop: boolean }) => {
  const ref = s.run(() =>
    injectOverlayRuntime().mount({
      id: 'popup',
      component: ScenarioLeavingPopupComponent,
      autoFocus: false,
      ...options,
    }),
  );

  s.flush();

  return ref;
};

const pointerEventsOf = ({ elements }: OverlayRuntimeRef) =>
  [elements.hostElement, elements.paneElement, ...elements.paneElement.querySelectorAll('*')].map(
    (element) => getComputedStyle(element).pointerEvents,
  );

describe('pointer events of a leaving overlay', () => {
  const scenario = useScenario();

  it('lets presses through a non-modal overlay from the moment it closes', () => {
    const s = scenario();
    const ref = open(s, { modal: false, hasBackdrop: false });

    expect(pointerEventsOf(ref)).toEqual(['none', 'auto', 'auto', 'auto']);

    ref.close();

    expect(ref.state()).toBe('closing');
    expect(pointerEventsOf(ref)).toEqual(['none', 'none', 'none', 'none']);

    const reopened = open(s, { modal: false, hasBackdrop: false });

    expect(pointerEventsOf(reopened)).toEqual(['none', 'auto', 'auto', 'auto']);
    reopened.close();
    s.flush();
  });

  it.each([
    { modal: true, hasBackdrop: true },
    { modal: false, hasBackdrop: true },
  ])('keeps swallowing presses while it leaves with %o', (options) => {
    const s = scenario();
    const ref = open(s, options);

    ref.close();

    expect(ref.state()).toBe('closing');
    expect(pointerEventsOf(ref)).not.toContain('none');
    s.flush();
  });
});
