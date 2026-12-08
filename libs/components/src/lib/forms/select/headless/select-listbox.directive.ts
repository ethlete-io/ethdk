import { Directive, ElementRef, afterNextRender, computed, inject } from '@angular/core';
import { registerSingleton } from '../../form-field/headless';
import { RuntimeError, createComponentId } from '@ethlete/core';
import { SELECT_ERROR_CODES } from '../select-errors';
import { SelectDirective } from './select.directive';

/**
 * The listbox of a select that holds its options and handles their keyboard navigation.
 */
@Directive({
  selector: '[etSelectListbox]',
  exportAs: 'etSelectListbox',
  host: {
    role: 'listbox',
    '[attr.aria-labelledby]': 'labelledBy()',
    '[attr.aria-multiselectable]': 'multiselectable()',
  },
})
export class SelectListboxDirective {
  /** @internal */
  public select = inject(SelectDirective, { optional: true });
  public elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly id: string;

  protected labelledBy = computed(() => {
    const select = this.select;

    if (!select) {
      return null;
    }

    const trigger = select.registeredTrigger();
    const namedBy = trigger?.isGeneric() ? select.registeredSearch() : trigger;

    return select.labelId() ?? namedBy?.elementRef.nativeElement.id ?? null;
  });

  protected multiselectable = computed(() => (this.select?.multiple() ? true : null));

  constructor() {
    const element = this.elementRef.nativeElement;

    if (!element.id) {
      element.id = createComponentId('et-select-listbox');
    }

    this.id = element.id;

    registerSingleton(this.select?.registeredListbox, this);

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.select) {
          throw new RuntimeError(
            SELECT_ERROR_CODES.LISTBOX_OUTSIDE_SELECT,
            '[SelectListboxDirective] etSelectListbox must be rendered inside the surface of an [etSelect] element.',
            { element: this.elementRef.nativeElement },
          );
        }
      });
    }
  }
}
