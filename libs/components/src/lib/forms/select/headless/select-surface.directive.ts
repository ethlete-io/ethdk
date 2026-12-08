import { Directive, TemplateRef, afterNextRender, inject } from '@angular/core';
import { registerSingleton } from '../../form-field/headless';
import { injectHostElement, RuntimeError } from '@ethlete/core';
import { SELECT_ERROR_CODES } from '../select-errors';
import { SelectDirective } from './select.directive';

export type SelectSurfaceContext = {
  $implicit: SelectDirective;
  select: SelectDirective;
  close: () => void;
};

/**
 * Marks the `ng-template` that holds the panel content of a select.
 */
@Directive({
  selector: 'ng-template[etSelectSurface]',
  exportAs: 'etSelectSurface',
})
export class SelectSurfaceDirective {
  private hostElement = injectHostElement();

  private select = inject(SelectDirective, { optional: true });
  public templateRef = inject<TemplateRef<SelectSurfaceContext>>(TemplateRef);

  constructor() {
    registerSingleton(this.select?.registeredSurface, this);

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.select) {
          throw new RuntimeError(
            SELECT_ERROR_CODES.SURFACE_OUTSIDE_SELECT,
            '[SelectSurfaceDirective] etSelectSurface must be placed inside an [etSelect] element.',
            { element: this.hostElement },
          );
        }
      });
    }
  }
}
