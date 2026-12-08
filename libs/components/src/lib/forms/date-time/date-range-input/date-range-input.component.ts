import { Component, ViewEncapsulation, booleanAttribute, computed, inject, input } from '@angular/core';
import { CALENDAR_IMPORTS } from '../../../calendar';
import { CALENDAR_ICON, IconDirective, TIMES_ICON, provideIcons } from '../../../icon';
import { InputMaskDirective } from '../../masked-input/headless';
import { DatePickerPanelComponent } from '../date-picker-panel.component';
import { DateRangePresetsComponent } from '../date-range-presets.component';
import { DatePickerSurfaceDirective } from '../picker/date-picker-surface.directive';
import { DatePickerTriggerDirective } from '../picker/date-picker-trigger.directive';
import { DateRangeInputDirective, DateRangeInputFieldDirective } from './headless';
import { injectFormFieldLabels } from '../../../forms/form-field/form-field-labels';
import { injectDateTimeLabels } from '../../../forms/date-time/date-time-labels';
import { ControlSuffixDirective } from '../../form-field/partials';
import { ACCESSIBLE_NAME_INPUTS } from '../../form-field/headless';
import { FIELD_STATE_INPUTS } from '../../form-field/headless/field-state-control.directive';
import { mountRangeInputShellStyles } from '../range-input-shell-styles.component';

/**
 * A form field for a date range with typed start and end and a calendar popover. Use
 * `<et-date-range-input>` inside `et-form-field`.
 */
@Component({
  selector: 'et-date-range-input',
  templateUrl: './date-range-input.component.html',
  styleUrl: './date-range-input.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [
    ControlSuffixDirective,
    ...CALENDAR_IMPORTS,
    DateRangeInputFieldDirective,
    DatePickerSurfaceDirective,
    DatePickerTriggerDirective,
    DatePickerPanelComponent,
    DateRangePresetsComponent,
    IconDirective,
    InputMaskDirective,
  ],
  providers: [provideIcons(CALENDAR_ICON, TIMES_ICON)],
  hostDirectives: [
    {
      directive: DateRangeInputDirective,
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
        'startPlaceholder',
        'endPlaceholder',
        'autocomplete',
        'parseErrorMessage',
        'valueFormat',
        'displayFormat',
        'locale',
        'mask',
        'minDate',
        'maxDate',
        'dateFilter',
        'startAt',
        'precision',
        'timeZone',
        'startView',
        'dateClass',
        'weekNumbers',
        'firstDayOfWeek',
        'rangeSelectionStrategy',
        'comparisonStart',
        'comparisonEnd',
        'presets',
        'pickerOpen',
        'startAriaLabel',
        'endAriaLabel',
        ...ACCESSIBLE_NAME_INPUTS,
        ...FIELD_STATE_INPUTS,
      ],
      outputs: ['valueChange', 'mixedChange', 'touchedChange', 'touch', 'pickerOpenChange'],
    },
  ],
  host: {
    class: 'et-date-range-input',
    role: 'group',
    '[attr.aria-label]': 'rangeInput.ariaLabel() || null',
    '[attr.aria-labelledby]': 'rangeInput.labelId()',
  },
})
export class DateRangeInputComponent {
  private dateTimeLabels = injectDateTimeLabels();

  private formFieldLabels = injectFormFieldLabels();

  protected rangeInput = inject(DateRangeInputDirective);

  public pickerTriggerLabel = input<string | null>(null);
  public dialogLabel = input<string | null>(null);

  /** Shows a clear (×) control while a value is set. */
  public clearable = input(true, { transform: booleanAttribute });
  public clearLabel = input<string | null>(null);

  protected resolvedStartAriaLabel = computed(
    () => this.rangeInput.startAriaLabel() ?? this.dateTimeLabels().startDate,
  );

  protected resolvedEndAriaLabel = computed(() => this.rangeInput.endAriaLabel() ?? this.dateTimeLabels().endDate);

  protected resolvedPickerTriggerLabel = computed(
    () => this.pickerTriggerLabel() ?? this.dateTimeLabels().openCalendar,
  );

  protected resolvedDialogLabel = computed(() => this.dialogLabel() ?? this.dateTimeLabels().chooseDateRange);

  protected resolvedClearLabel = computed(() => this.clearLabel() ?? this.formFieldLabels().clear);

  protected showClear = computed(() => this.clearable() && this.rangeInput.hasValue() && this.rangeInput.interactive());

  constructor() {
    mountRangeInputShellStyles();
  }

  protected handleClearClick(event: Event) {
    // clearing must not bubble into the form field's frame-click handling
    event.stopPropagation();
    this.rangeInput.clearRange();
  }

  public focus(options?: FocusOptions) {
    this.rangeInput.focus(options);
  }
}
