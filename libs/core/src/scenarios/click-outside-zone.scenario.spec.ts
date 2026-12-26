import 'zone.js';
import {
  ApplicationRef,
  Component,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { ClickOutsideDirective } from '../index';

@Component({
  selector: 'et-scenario-zone-popover',
  imports: [ClickOutsideDirective],
  template: `
    <button (click)="open.set(true)" class="opener" type="button">Open</button>
    @if (open()) {
      <div (etClickOutside)="close()" class="panel"><p class="text">Panel</p></div>
    }
    <p class="outside">Elsewhere</p>
  `,
})
class ZonePopoverComponent {
  open = signal(false);
  closed = 0;

  close() {
    this.closed++;
    this.open.set(false);
  }
}

const press = async (app: ApplicationRef, selector: string) => {
  const target = document.querySelector(selector);

  if (!target) throw new Error(`${selector} not rendered`);

  target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }));
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  await app.whenStable();
};

describe('scenario: etClickOutside on an element its opener renders', () => {
  let app: ApplicationRef;

  afterEach(() => {
    app.destroy();
    document.body.innerHTML = '';
  });

  it.each([
    { name: 'zone.js', provider: provideZoneChangeDetection() },
    { name: 'zoneless', provider: provideZonelessChangeDetection() },
  ])('stays open on the opening click and closes on the next one outside ($name)', async ({ provider }) => {
    document.body.innerHTML = '<et-scenario-zone-popover></et-scenario-zone-popover>';
    app = await bootstrapApplication(ZonePopoverComponent, { providers: [provider] });

    const popover = app.components[0]?.instance as ZonePopoverComponent;

    await press(app, '.opener');

    expect(popover.closed).toBe(0);
    expect(document.querySelector('.panel')).not.toBeNull();

    await press(app, '.text');

    expect(popover.closed).toBe(0);

    await press(app, '.outside');

    expect(popover.closed).toBe(1);
    expect(document.querySelector('.panel')).toBeNull();
  });
});
