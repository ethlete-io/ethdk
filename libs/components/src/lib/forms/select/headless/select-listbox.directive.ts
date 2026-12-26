import { Directive, ElementRef, afterNextRender, computed, inject } from '@angular/core';
import { registerSingleton } from '../../form-field/headless';
import { RuntimeError, createComponentId } from '@ethlete/core';
import { SELECT_ERROR_CODES } from '../select-errors';
import { SelectDirective } from './select.directive';

/**
 * Registers a select's listbox and supplies its accessible name and multiselect state.
 */
@Directive({
  selector: '[etSelectListbox]',
  exportAs: 'etSelectListbox',
  host: {
    role: 'listbox',
    '[attr.aria-label]': 'ariaLabel()',
    '[attr.aria-labelledby]': 'labelledBy()',
    '[attr.aria-multiselectable]': 'multiselectable()',
  },
})
export class SelectListboxDirective {
  /** @internal */
  public select = inject(SelectDirective, { optional: true });
  public elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly id: string;

  // a name taken from the combobox by reference is its value, not its `aria-label`, so the label is copied
  protected ariaLabel = computed(() => {
    const select = this.select;

    if (!select || select.labelId()) {
      return null;
    }

    return select.ariaLabel() || select.registeredTrigger()?.accessibleLabel() || null;
  });

  protected labelledBy = computed(() => {
    const select = this.select;

    if (!select || this.ariaLabel()) {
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
