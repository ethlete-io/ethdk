import {
  booleanAttribute,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { FormCheckboxControl, ValidationError } from '@angular/forms/signals';
import { FORM_FIELD_CONTROL_TYPES, FORM_FIELD_TOKEN, FormFieldControl } from '../../form-field/headless';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';
import { controlTouches } from '../../../internals/touch-output';

/**
 * Headless checkbox form control: `checked`, `indeterminate`, disabled, readonly and validation
 * state.
 */
@Directive({
  selector: '[etCheckbox]',
  host: {
    role: 'checkbox',
    '[attr.aria-checked]': 'ariaChecked()',
    '[attr.aria-invalid]': 'shouldDisplayError() || null',
    '[attr.aria-disabled]': 'disabled() || null',
    '[attr.aria-readonly]': 'readonly() || null',
    '[attr.data-readonly]': 'readonly() || null',
    '[attr.aria-required]': 'required() || null',
    '[attr.aria-describedby]': 'describedBy() || null',
    '[attr.aria-label]': 'ariaLabel() || null',
    '[attr.aria-labelledby]': 'labelId() || null',
    '[attr.tabindex]': 'disabled() ? -1 : 0',
    '(click)': 'toggle()',
    // toggle on keydown.space to match switch and the selection options (one activation phase
    // across the family), preventing the default page scroll
    '(keydown.space)': 'handleSpaceKeydown($event)',
    '(blur)': 'touched.set(true)',
  },
})
export class CheckboxDirective extends FieldStateControlDirective implements FormCheckboxControl, FormFieldControl {
  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);
  private el = inject<ElementRef<HTMLElement>>(ElementRef);

  public checked = model(false);
  public indeterminate = model(false);
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  /** View-only: keeps the normal look and focusability but blocks toggling (unlike `disabled`). */
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');
  public touch = outputFromObservable(controlTouches(this.touched));

  public ariaChecked = computed(() => {
    if (this.indeterminate()) {
      return 'mixed';
    }

    return this.checked();
  });

  public shouldDisplayError = computed(() => this.touched() && this.invalid());

  public describedBy = signal<string | null>(null);
  public controlType = signal(FORM_FIELD_CONTROL_TYPES.CHECKBOX);

  constructor() {
    super();

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterControl(this));
  }

  /** @internal */
  public handleSpaceKeydown(event: Event) {
    event.preventDefault();

    if (!(event as KeyboardEvent).repeat) this.toggle();
  }

  public toggle() {
    if (this.disabled() || this.readonly()) {
      return;
    }

    if (this.indeterminate()) {
      this.indeterminate.set(false);
      this.checked.set(true);

      return;
    }

    this.checked.update((value) => !value);
  }

  public activate() {
    if (this.disabled()) return;

    // readonly stays focusable (view-only), it just cannot toggle
    this.toggle();
    this.focus({ focusVisible: false });
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) return;

    this.el.nativeElement.focus(options);
  }
}
