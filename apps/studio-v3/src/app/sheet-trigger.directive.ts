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
class SheetSurfaceComponent {
  public template = input.required<TemplateRef<unknown>>();
}

const sheetStrategies = () => {
  const [sheet] = bottomSheetOverlayStrategy()();
  const [side] = rightSheetOverlayStrategy()();

  return [sheet, side && { ...side, breakpoint: 'md' as const }].filter((entry) => !!entry);
};

export const frameBoxOf = (element: Element) =>
  // eslint-disable-next-line ethlete/no-dom-query -- the frame box is drawn by the canvas, outside the free page's own tree
  element.closest<HTMLElement>('[data-frame-key]') ?? undefined;

/** Opens `etSheetTrigger`'s template in the SDK bottom sheet on a narrow screen and in the right sheet from `md` on. */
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
      strategies: sheetStrategies,
      bindings: [inputBinding('template', () => this.template())],
    });
  }
}
