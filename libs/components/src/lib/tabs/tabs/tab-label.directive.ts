import { Directive, TemplateRef, inject } from '@angular/core';

/**
 * Provides a template as the label of an `et-tab`, for a label that needs markup.
 */
@Directive({
  selector: '[etTabLabel]',
})
export class TabLabelDirective {
  public templateRef = inject<TemplateRef<unknown>>(TemplateRef);
}
