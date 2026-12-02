import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import '../../test-helpers';
import { AccordionDirective } from './headless';
import { AccordionComponent } from './accordion.component';
import { ACCORDION_IMPORTS } from './accordion.imports';

@Component({
  selector: 'et-test-scroll-host',
  template: `<et-accordion label="Details">body</et-accordion>`,
  imports: [ACCORDION_IMPORTS],
})
class ScrollHostComponent {}

const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top });

const open = async () => {
  const fixture = TestBed.createComponent(ScrollHostComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const trigger = el.querySelector<HTMLButtonElement>('.et-accordion-trigger')!;
  const panel = el.querySelector<HTMLElement>('.et-accordion-panel')!;

  Object.defineProperty(document.documentElement, 'clientHeight', { value: 600, configurable: true });
  const scrollTo = vi.fn();
  document.documentElement.scrollTo = scrollTo;
  trigger.getBoundingClientRect = () => rect(700, 740) as DOMRect;
  panel.getBoundingClientRect = () => rect(740, 1500) as DOMRect;

  let finish!: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  panel.getAnimations = () =>
    [
      { playState: 'running', effect: { getComputedTiming: () => ({ endTime: 300 }) }, finished },
    ] as unknown as Animation[];

  fixture.debugElement
    .query(By.directive(AccordionComponent))
    .injector.get(AccordionDirective)
    .toggleFromTrigger({ isTrusted: true } as MouseEvent);

  fixture.detectChanges();
  await fixture.whenStable();

  const settle = async () => {
    finish();
    await new Promise((resolve) => setTimeout(resolve));
  };

  return { trigger, scrollTo, settle };
};

describe('accordion scrollOnOpen user input', () => {
  it('scrolls after the open animation when there is no user input', async () => {
    const { scrollTo, settle } = await open();
    await settle();

    expect(scrollTo).toHaveBeenCalled();
  });

  it.each([
    ['wheel', () => new WheelEvent('wheel', { bubbles: true })],
    ['touchmove', () => new Event('touchmove', { bubbles: true })],
    ['scroll key', () => new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })],
  ])('a %s during the animation cancels the scroll', async (_name, createEvent) => {
    const { scrollTo, settle } = await open();
    document.body.dispatchEvent(createEvent());
    await settle();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
