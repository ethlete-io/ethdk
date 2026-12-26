import { Component, inject, input, ViewEncapsulation } from '@angular/core';
import { createCanAnimateSignal, ProvideColorDirective } from '@ethlete/core';
import { injectFormFieldDefaults } from '../../form-field/form-field-defaults';
import { FormFieldSize } from '../../form-field/form-field.variants';
import { FormSupportComponent } from '../../form-field/partials/form-support.component';
import { FormFieldDirective, injectFormSupport, provideFormSupport } from '../../form-field/headless';
import { SelectionListDirective } from '../../selection-list/headless';
import { SelectionListOrientation } from '../selection-list.types';
import { ACCESSIBLE_NAME_INPUTS } from '../../form-field/headless';
import { FIELD_STATE_INPUTS } from '../../form-field/headless/field-state-control.directive';

/**
 * Lets the user select one value from projected `et-radio` options and lays them out by
 * `orientation`. Project `et-label` and `et-hint` directly into `<et-radio-group>`.
 */
@Component({
  selector: 'et-radio-group',
  templateUrl: './radio-group.component.html',
  styleUrl: './radio-group.component.css',
  encapsulation: ViewEncapsulation.None,
  imports: [FormSupportComponent],
  providers: [provideFormSupport()],
  hostDirectives: [
    FormFieldDirective,
    {
      directive: SelectionListDirective,
      inputs: [
        'value',
        'mixed',
        'touched',
        'disabled',
        'readonly',
        'invalid',
        'errors',
        'required',
        'name',
        'pending',
        'compareWith',
        'keepUnrenderedValues',
        ...ACCESSIBLE_NAME_INPUTS,
        ...FIELD_STATE_INPUTS,
      ],
      outputs: ['valueChange', 'mixedChange', 'touchedChange', 'touch'],
    },
    { directive: ProvideColorDirective, inputs: ['etProvideColor:color'] },
  ],
  host: {
    class: 'et-radio-group',
    '[attr.data-size]': 'size()',
    '[attr.data-orientation]': 'orientation()',
    '[attr.data-can-animate]': 'canAnimate.state() || null',
    '[attr.data-error]': 'support.displaysError() || null',
    '[attr.data-warning]': 'support.displaysWarning() || null',
    '[style.display]': 'list.hidden() ? "none" : null',
    '[attr.aria-busy]': 'list.pending() ? "true" : null',
  },
})
export class RadioGroupComponent {
  protected list = inject(SelectionListDirective);
  public support = injectFormSupport();
  public size = input<FormFieldSize>(injectFormFieldDefaults().size);

  /**
   * Lay the options out in a row instead of a column. Horizontal wraps, and the group's label and its
   * error/hint block keep their own lines above and below - only the options flow.
   */
  public orientation = input<SelectionListOrientation>('vertical');

  public canAnimate = createCanAnimateSignal();

  public focus(options?: FocusOptions) {
    this.list.focus(options);
  }
}
