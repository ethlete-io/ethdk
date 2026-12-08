import { Directive, InjectionToken } from '@angular/core';

export const OVERLAY_ROUTER_OUTLET_DISABLED_TEMPLATE_TOKEN =
  new InjectionToken<OverlayRouterOutletDisabledTemplateDirective>('OVERLAY_ROUTER_OUTLET_DISABLED_TEMPLATE_TOKEN');

/**
 * Provides the template an `et-overlay-router-outlet` shows while it is `disabled`.
 */
@Directive({
  selector: 'ng-template[etOverlayRouterOutletDisabledTemplate]',
  providers: [
    {
      provide: OVERLAY_ROUTER_OUTLET_DISABLED_TEMPLATE_TOKEN,
      useExisting: OverlayRouterOutletDisabledTemplateDirective,
    },
  ],
})
export class OverlayRouterOutletDisabledTemplateDirective {}
