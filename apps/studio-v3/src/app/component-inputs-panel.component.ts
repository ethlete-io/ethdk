import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import {
  CHOICE_FIELD_IMPORTS,
  FORM_FIELD_IMPORTS,
  INPUT_IMPORTS,
  NUMBER_INPUT_IMPORTS,
  SELECT_IMPORTS,
  SWITCH_IMPORTS,
} from '@ethlete/components';
import { InputTrial, InputValue, pictureChoicesOf, triedFieldsOf } from './component-inputs';
import { ProductImage } from './studio-bridge';

/** The inputs of the component opened alone as fields; a change is a trial and writes no file. */
@Component({
  selector: 'et-component-inputs-panel',
  template: `
    @for (field of fields(); track field.key) {
      <div [attr.data-input-field]="field.key">
        @switch (field.control) {
          @case ('flag') {
            <et-choice-field size="sm">
              <et-switch [checked]="field.value === true" (checkedChange)="change(field.key, $event)" />
              <et-label>{{ field.label }}</et-label>
            </et-choice-field>
          }
          @case ('number') {
            <et-form-field size="sm">
              <et-label>{{ field.label }}</et-label>
              <et-number-input [value]="numberOf(field.value)" (valueChange)="change(field.key, $event)" />
            </et-form-field>
          }
          @case ('choice') {
            <et-form-field size="sm">
              <et-label>{{ field.label }}</et-label>
              <et-select [value]="field.value" (valueChange)="change(field.key, $event)" clearable="false">
                @for (choice of field.choices; track choice.value) {
                  <et-select-option [value]="choice.value" [label]="choice.label">{{ choice.label }}</et-select-option>
                }
              </et-select>
            </et-form-field>
          }
          @default {
            <et-form-field size="sm">
              <et-label>{{ field.label }}</et-label>
              <et-input [value]="textOf(field.value)" (valueChange)="change(field.key, $event)" />
            </et-form-field>
          }
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    CHOICE_FIELD_IMPORTS,
    FORM_FIELD_IMPORTS,
    INPUT_IMPORTS,
    NUMBER_INPUT_IMPORTS,
    SELECT_IMPORTS,
    SWITCH_IMPORTS,
  ],
  host: { class: 'flex flex-col gap-3 py-2' },
})
export class ComponentInputsPanelComponent {
  public trial = input.required<InputTrial>();
  public images = input<readonly ProductImage[]>([]);
  public valueChange = output<{ key: string; value: InputValue }>();

  protected fields = computed(() =>
    triedFieldsOf(this.trial()).map((field) => {
      const choices =
        field.kind === 'state'
          ? field.choices
          : field.kind === 'picture'
            ? pictureChoicesOf(field.startValue, this.images())
            : [];
      const isNumber = field.kind === 'value' && (field.valueType === 'number' || typeof field.startValue === 'number');
      const isFlag = field.kind === 'flag' || (field.kind === 'value' && typeof field.startValue === 'boolean');
      const control = choices.length ? 'choice' : isFlag ? 'flag' : isNumber ? 'number' : 'text';

      return { key: field.key, label: field.label, value: field.value, choices, control };
    }),
  );

  protected change(key: string, value: unknown) {
    if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number')
      this.valueChange.emit({ key, value });
  }

  protected textOf(value: InputValue | undefined) {
    return typeof value === 'string' ? value : '';
  }

  protected numberOf(value: InputValue | undefined) {
    return typeof value === 'number' ? value : null;
  }
}
