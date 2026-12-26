import { Component } from '@angular/core';
import {
  AnimatedLifecycleDirective,
  focusOverlayTextField,
  injectOverlayRuntime,
  resolveInitialFocusTarget,
} from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-initial-focus-overlay',
  template: '<button class="scenario-first" type="button">first</button><input class="scenario-field" />',
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioInitialFocusOverlayComponent {}

@Component({
  selector: 'et-scenario-search-overlay',
  template: '<input aria-label="Search" type="search" /><button type="button">Close</button>',
  hostDirectives: [AnimatedLifecycleDirective],
})
class ScenarioSearchOverlayComponent {}

describe('overlay initial focus scenarios', () => {
  const scenario = useScenario();

  it('swallows Enter and Space on the trigger while a modal overlay enters, not after it closed', () => {
    const s = scenario();
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const press = (type: 'keydown' | 'keyup', key: string) => {
      const event = new KeyboardEvent(type, { key, cancelable: true, bubbles: true });
      trigger.dispatchEvent(event);

      return event.defaultPrevented;
    };

    const overlay = s.run(() =>
      injectOverlayRuntime().mount({ id: 'entering', component: ScenarioInitialFocusOverlayComponent }),
    );
    const whileEntering = [press('keydown', 'Enter'), press('keydown', ' '), press('keyup', ' ')];
    const otherKey = press('keydown', 'a');
    s.flush();
    overlay.close();
    s.flush();
    const afterClose = press('keydown', 'Enter');
    trigger.remove();

    expect(whileEntering).toEqual([true, true, true]);
    expect(otherKey).toBe(false);
    expect(afterClose).toBe(false);
  });

  it('focuses a first-tabbable search field before mount returns, traps Tab and restores focus', () => {
    const s = scenario();
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const activation = vi.spyOn(window, 'navigator', 'get').mockReturnValue({
      userActivation: { isActive: true },
    } as Navigator);
    const layout = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([{} as DOMRect] as unknown as DOMRectList);

    const overlay = s.run(() =>
      injectOverlayRuntime().mount({ id: 'search', component: ScenarioSearchOverlayComponent }),
    );
    const focusAtReturn = document.activeElement;
    const pane = overlay.elements.paneElement;
    const stateAtReturn = overlay.state();
    s.flush();
    const field = pane.querySelector('input');
    const closeButton = pane.querySelector('button');
    const focusAfterEnter = document.activeElement;
    const wrap = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true, bubbles: true });
    field?.dispatchEvent(wrap);
    const focusAfterWrap = document.activeElement;
    overlay.close();
    s.flush();
    const focusAfterClose = document.activeElement;
    layout.mockRestore();
    activation.mockRestore();
    trigger.remove();

    expect(field).not.toBeNull();
    expect(focusAfterEnter).toBe(field);
    expect(focusAtReturn).toBe(field);
    expect(stateAtReturn).toBe('mounting');
    expect(focusAfterWrap).toBe(closeButton);
    expect(focusAfterClose).toBe(trigger);
  });

  it('waits for enter when a button is the first tabbable and an input follows it', () => {
    const s = scenario();
    const trigger = document.body.appendChild(document.createElement('button'));
    trigger.focus();
    const activation = vi.spyOn(window, 'navigator', 'get').mockReturnValue({
      userActivation: { isActive: true },
    } as Navigator);
    const layout = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([{} as DOMRect] as unknown as DOMRectList);

    const overlay = s.run(() =>
      injectOverlayRuntime().mount({ id: 'button-first', component: ScenarioInitialFocusOverlayComponent }),
    );
    const focusAtReturn = document.activeElement;
    s.frame();
    const focusAfterFirstFrame = document.activeElement;
    s.flush();
    const closeButton = overlay.elements.paneElement.querySelector('button');
    const focusAfterEnter = document.activeElement;

    overlay.close();
    s.flush();
    layout.mockRestore();
    activation.mockRestore();
    trigger.remove();

    expect(focusAtReturn).toBe(trigger);
    expect(focusAfterFirstFrame).toBe(trigger);
    expect(focusAfterEnter).toBe(closeButton);
  });

  it('keeps focus on a field the user focused while the overlay was still entering', () => {
    const s = scenario();
    const overlay = s.run(() =>
      injectOverlayRuntime().mount({
        id: 'entering',
        component: ScenarioInitialFocusOverlayComponent,
        autoFocus: '.scenario-first',
      }),
    );

    s.frame(1);
    const field = overlay.elements.paneElement.querySelector<HTMLInputElement>('.scenario-field');
    field?.focus();
    s.flush();

    expect(document.activeElement).toBe(field);

    overlay.close();
    s.flush();
  });

  it('still moves focus into the pane when nothing inside it is focused', () => {
    const s = scenario();
    const overlay = s.run(() =>
      injectOverlayRuntime().mount({
        id: 'idle',
        component: ScenarioInitialFocusOverlayComponent,
        autoFocus: '.scenario-first',
      }),
    );

    s.flush();

    expect(document.activeElement).toBe(overlay.elements.paneElement.querySelector('.scenario-first'));

    overlay.close();
    s.flush();
  });
  it('focuses the resolved initial text field inside the gesture and releases the pane when it is not editable', () => {
    const s = scenario();
    const pane = document.body.appendChild(document.createElement('div'));
    pane.innerHTML =
      '<button class="b" type="button">b</button><input class="f" type="search" /><input class="r" readonly />';
    const layout = vi
      .spyOn(HTMLElement.prototype, 'getClientRects')
      .mockReturnValue([{} as DOMRect] as unknown as DOMRectList);
    const resolve = (autoFocus: string) => () => resolveInitialFocusTarget({ paneElement: pane, autoFocus, document });

    focusOverlayTextField(pane, resolve('first-tabbable'));
    const afterButton = document.activeElement;
    const classAfterButton = pane.classList.contains('et-overlay-focus-before-enter');

    focusOverlayTextField(pane, resolve('.f'));
    const afterField = document.activeElement;
    const classAfterField = pane.classList.contains('et-overlay-focus-before-enter');

    pane.querySelector<HTMLElement>('.b')?.focus();
    focusOverlayTextField(pane, resolve('.r'));
    const afterReadonly = document.activeElement;

    layout.mockRestore();
    pane.remove();
    s.flush();

    expect(afterButton).not.toBe(pane.querySelector('.f'));
    expect(classAfterButton).toBe(false);
    expect(afterField).toBe(pane.querySelector('.f'));
    expect(classAfterField).toBe(true);
    expect(afterReadonly).toBe(pane.querySelector('.b'));
  });
});
