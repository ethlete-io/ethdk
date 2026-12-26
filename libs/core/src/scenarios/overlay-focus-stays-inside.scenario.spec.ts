import { Component } from '@angular/core';
import { AnimatedLifecycleDirective, injectOverlayRuntime } from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-text-dialog',
  template: `<p>Loading</p>`,
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioTextDialogComponent {}

@Component({
  selector: 'et-scenario-heading-dialog',
  template: `
    <h2>Heading</h2>
    <button id="first" type="button">First</button>
    <button id="last" type="button">Last</button>
    <p id="trailing" tabindex="-1">Trailing</p>
  `,
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioHeadingDialogComponent {}

const byId = (id: string) => document.getElementById(id) as HTMLElement;

const pressTab = (shiftKey = false) => {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
  document.activeElement?.dispatchEvent(event);

  return event;
};

describe('overlay focus stays inside scenarios', () => {
  const scenario = useScenario();
  let trigger: HTMLButtonElement;

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
  });

  afterEach(() => {
    trigger.remove();
    vi.restoreAllMocks();
  });

  it('moves focus off the trigger onto a dialog that has nothing to focus yet', () => {
    const s = scenario();
    const dialog = s.run(() =>
      injectOverlayRuntime().mount({ id: 'text-dialog', component: ScenarioTextDialogComponent, role: 'dialog' }),
    );
    s.flush();

    expect(document.activeElement).toBe(dialog.elements.hostElement);
    expect(pressTab().defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(dialog.elements.hostElement);

    dialog.close();
    s.flush();
    expect(document.activeElement).toBe(trigger);
  });

  it('focuses a plain heading for autoFocus first-heading and keeps Tab inside the dialog', () => {
    const s = scenario();
    const dialog = s.run(() =>
      injectOverlayRuntime().mount({
        id: 'heading-dialog',
        component: ScenarioHeadingDialogComponent,
        role: 'dialog',
        autoFocus: 'first-heading',
      }),
    );
    s.flush();

    expect(document.activeElement).toBe(dialog.elements.paneElement.querySelector('h2'));

    expect(pressTab(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId('last'));

    byId('trailing').focus();
    expect(pressTab().defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId('first'));

    byId('first').focus();
    expect(pressTab().defaultPrevented).toBe(false);

    dialog.close();
    s.flush();
  });
});
