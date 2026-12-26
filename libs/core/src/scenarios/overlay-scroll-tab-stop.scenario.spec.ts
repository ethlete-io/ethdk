import { Component } from '@angular/core';
import { AnimatedLifecycleDirective, injectOverlayRuntime } from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-scroll-track-overlay',
  template: '<div data-et-scroll-tab-stop tabindex="0">text</div><button type="button">Close</button>',
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioScrollTrackOverlayComponent {}

describe('overlay scroll tab stop scenarios', () => {
  const scenario = useScenario();

  it('opens on the first control, not on a scroll track, and Tab wraps through the track', () => {
    const s = scenario();
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    onTestFinished(() => void vi.restoreAllMocks());

    const overlay = s.run(() =>
      injectOverlayRuntime().mount({ id: 'scroll-track', component: ScenarioScrollTrackOverlayComponent }),
    );
    s.flush();
    const { paneElement } = overlay.elements;
    const button = paneElement.querySelector('button');

    expect(document.activeElement).toBe(button);

    button?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(paneElement.querySelector('[data-et-scroll-tab-stop]'));

    overlay.close();
    s.flush();
  });
});
