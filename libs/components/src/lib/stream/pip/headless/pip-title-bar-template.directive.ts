import { Directive, TemplateRef, inject } from '@angular/core';

/**
 * Provides the title bar template of a picture-in-picture window.
 */
@Directive({
  selector: 'ng-template[etPipTitleBar]',
})
export class PipTitleBarTemplateDirective {
  public template = inject<TemplateRef<unknown>>(TemplateRef);
}
