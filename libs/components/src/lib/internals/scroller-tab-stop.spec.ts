import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SkipScrollerTabStopDirective } from './scroller-tab-stop';

@Component({
  template: `
    <div class="scroller" etSkipScrollerTabStop>
      <p>text</p>
      @if (hasButton()) {
        <button type="button">Go</button>
      }
    </div>
  `,
  imports: [SkipScrollerTabStopDirective],
})
class HostComponent {
  public hasButton = signal(true);
}

describe('SkipScrollerTabStopDirective', () => {
  beforeEach(() => {
    // jsdom lays nothing out, and `isFocusable` reads a client rect to tell a rendered element apart.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  const create = async (hasButton: boolean) => {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.componentInstance.hasButton.set(hasButton);
    await fixture.whenStable();

    return { fixture, scroller: fixture.nativeElement.querySelector('.scroller') as HTMLElement };
  };

  const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const release = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));

  it('takes the scroller out of the tab order for the length of a Tab press', async () => {
    const { scroller } = await create(true);

    expect(scroller.hasAttribute('tabindex')).toBe(false);

    press('ArrowDown');
    expect(scroller.hasAttribute('tabindex')).toBe(false);

    press('Tab');
    expect(scroller.getAttribute('tabindex')).toBe('-1');

    scroller.querySelector('button')?.focus();
    expect(scroller.getAttribute('tabindex')).toBe('-1');

    release('Tab');
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('puts the tab stop back after a held Tab', async () => {
    const { scroller } = await create(true);

    press('Tab');
    press('Tab');
    expect(scroller.getAttribute('tabindex')).toBe('-1');

    release('Tab');
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('puts the tab stop back when the window loses the focus before the key is released', async () => {
    const { scroller } = await create(true);

    press('Tab');
    window.dispatchEvent(new Event('blur'));
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves the tab stop of a scroller with nothing focusable inside', async () => {
    const { scroller } = await create(false);

    press('Tab');
    expect(scroller.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves a tabindex the consumer set', async () => {
    const { scroller } = await create(true);

    scroller.setAttribute('tabindex', '0');
    press('Tab');
    release('Tab');
    expect(scroller.getAttribute('tabindex')).toBe('0');
  });
});
