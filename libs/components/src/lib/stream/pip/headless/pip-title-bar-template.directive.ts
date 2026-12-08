import { Directive, TemplateRef, inject } from '@angular/core';

/**
 * Supplies a custom title bar by applying `etPipTitleBar` to an `ng-template` inside a
 * picture-in-picture window.
 */
@Directive({
  selector: 'ng-template[etPipTitleBar]',
})
export class PipTitleBarTemplateDirective {
  public template = inject<TemplateRef<unknown>>(TemplateRef);
}
