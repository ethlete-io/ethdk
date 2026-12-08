import { Component, ViewEncapsulation, booleanAttribute, computed, inject, input } from '@angular/core';
import { IconDirective, TIMES_ICON, provideIcons } from '../../../icon';
import { DurationInputDirective, DurationInputFieldDirective } from './headless';
import { injectFormFieldLabels } from '../../../forms/form-field/form-field-labels';
import { ACCESSIBLE_NAME_INPUTS } from '../../form-field/headless';
import { FIELD_STATE_INPUTS } from '../../form-field/headless/field-state-control.directive';

/**
 * A form field for a duration such as hours and minutes, typed in a compact format. Use
 * `<et-duration-input>` inside `et-form-field`.
 */
@Component({
  selector: 'et-duration-input',
  templateUrl: './duration-input.component.html',
  styleUrl: './duration-input.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [DurationInputFieldDirective, IconDirective],
  providers: [provideIcons(TIMES_ICON)],
  hostDirectives: [
    {
      directive: DurationInputDirective,
      inputs: [
        'value',
        'mixed',
        'mixedLabel',
        'touched',
        'disabled',
        'readonly',
        'invalid',
        'errors',
        'required',
        'name',
        'placeholder',
        'autocomplete',
        'parseErrorMessage',
        'durationFormat',
        ...ACCESSIBLE_NAME_INPUTS,
        ...FIELD_STATE_INPUTS,
      ],
      outputs: ['valueChange', 'mixedChange', 'touchedChange', 'touch'],
    },
  ],
  host: {
    class: 'et-duration-input',
    '(click)': 'durationInput.activate()',
  },
})
export class DurationInputComponent {
  private formFieldLabels = injectFormFieldLabels();

  protected durationInput = inject(DurationInputDirective);

  /** Shows a clear (×) control while a value or pending text is set. */
  public clearable = input(true, { transform: booleanAttribute });
  public clearLabel = input<string | null>(null);

  protected resolvedClearLabel = computed(() => this.clearLabel() ?? this.formFieldLabels().clear);

  protected showClear = computed(
    () =>
      this.clearable() &&
      this.durationInput.hasValue() &&
      !this.durationInput.disabled() &&
      !this.durationInput.readonly(),
  );

  protected handleClearClick(event: Event) {
    // clearing must not bubble into the host's activate-on-click handling
    event.stopPropagation();
    this.durationInput.clearValue();
  }

  public focus(options?: FocusOptions) {
    this.durationInput.focus(options);
  }
}
