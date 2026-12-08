import { Directive, ElementRef, InjectionToken, OnDestroy, OnInit, TemplateRef, inject } from '@angular/core';
import { resolveClosestOverlay } from './get-closest-overlay';
import { injectOverlayManager } from './overlay-manager';
import { OVERLAY_REF, OverlayRef } from './overlay-ref';
import { getOverlayRefInternals } from './overlay-ref-internal';

export const OVERLAY_HEADER_TEMPLATE_TOKEN = new InjectionToken<OverlayHeaderTemplateDirective>(
  'OVERLAY_HEADER_TEMPLATE_TOKEN',
);

/**
 * Provides a template that replaces the header of an overlay, including on routed pages.
 */
@Directive({
  selector: 'ng-template[etOverlayHeaderTemplate]',
  providers: [
    {
      provide: OVERLAY_HEADER_TEMPLATE_TOKEN,
      useExisting: OverlayHeaderTemplateDirective,
    },
  ],
})
export class OverlayHeaderTemplateDirective implements OnInit, OnDestroy {
  private overlayRef: OverlayRef<object, unknown> | null = inject(OVERLAY_REF, { optional: true });
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  public template = inject<TemplateRef<unknown>>(TemplateRef);
  private overlayManager = injectOverlayManager();
  private unregister = getOverlayRefInternals(this.overlayRef)?.registerHeaderTemplate(this.template);

  public ngOnInit() {
    const overlayRef = resolveClosestOverlay({
      overlayRef: this.overlayRef,
      element: this.elementRef,
      openOverlays: this.overlayManager.openOverlays(),
    });

    if (overlayRef !== this.overlayRef) {
      this.unregister?.();
      this.overlayRef = overlayRef;
      this.unregister = getOverlayRefInternals(overlayRef)?.registerHeaderTemplate(this.template);
    }
  }

  public ngOnDestroy() {
    this.unregister?.();
  }
}
