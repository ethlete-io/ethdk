import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  Directive,
  ElementRef,
  inject,
  input,
  inputBinding,
  TemplateRef,
  ViewEncapsulation,
} from '@angular/core';
import { bottomSheetOverlayStrategy, injectOverlayManager, rightSheetOverlayStrategy } from '@ethlete/components';

@Component({
  selector: 'et-sheet-surface',
  template: `<ng-container [ngTemplateOutlet]="template()" />`,
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet],
  host: { class: 'block' },
})
export class SheetSurfaceComponent {
  public template = input.required<TemplateRef<unknown>>();
}

const PHONE_FRAME_ID = /:phone(?::|$)/u;

/** The frame device a canvas element sits in: a phone frame's id ends in `:phone`, a phone screen copy's id continues after it. */
export const frameDeviceOf = (element: Element): 'phone' | 'desktop' =>
  // eslint-disable-next-line ethlete/no-dom-query -- the canvas frame is the et-design-component-site host, which provides no device to its sections
  PHONE_FRAME_ID.test(element.closest('[data-frame-id]')?.getAttribute('data-frame-id') ?? '') ? 'phone' : 'desktop';

export const frameBoxOf = (element: Element) =>
  // eslint-disable-next-line ethlete/no-dom-query -- the frame box is drawn by the canvas, outside the free page's own tree
  element.closest<HTMLElement>('[data-frame-box]') ?? undefined;

/** Opens `etSheetTrigger`'s template in the SDK bottom sheet in a phone frame and in the right sheet in a desktop frame. */
@Directive({
  selector: '[etSheetTrigger]',
  host: { '(click)': 'open()', 'aria-haspopup': 'dialog' },
})
export class SheetTriggerDirective {
  private overlayManager = injectOverlayManager();
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  public template = input.required<TemplateRef<unknown>>({ alias: 'etSheetTrigger' });

  protected open() {
    const element = this.host.nativeElement;

    this.overlayManager.open(SheetSurfaceComponent, {
      origin: element,
      container: frameBoxOf(element),
      ariaLabel: element.textContent?.trim() || null,
      strategies: frameDeviceOf(element) === 'phone' ? bottomSheetOverlayStrategy() : rightSheetOverlayStrategy(),
      bindings: [inputBinding('template', () => this.template())],
    });
  }
}
