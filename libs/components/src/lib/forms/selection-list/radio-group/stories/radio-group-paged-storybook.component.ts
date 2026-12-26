import { JsonPipe } from '@angular/common';
import { Component, computed, input, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { ProvideColorDirective } from '@ethlete/core';
import { PAGINATION_IMPORTS } from '../../../../pagination';
import { LabelDirective } from '../../../form-field';
import { CHECKBOX_GROUP_IMPORTS, RADIO_GROUP_IMPORTS } from '../../selection-list.imports';

const PAGE_SIZE = 3;
const LAYOUTS = ['Main stage', 'Split screen', 'Player cam', 'Scoreboard', 'Replay', 'Interview', 'Lower third'];

@Component({
  selector: 'et-sb-radio-group-paged',
  template: `
    <div class="flex flex-col gap-6 p-8 font-sans" etProvideColor="brand">
      <et-radio-group [formField]="demoForm.layout" [keepUnrenderedValues]="keepUnrenderedValues()">
        <et-label>Layout</et-label>
        @for (layout of visibleLayouts(); track layout) {
          <et-radio [value]="layout">{{ layout }}</et-radio>
        }
      </et-radio-group>

      <et-checkbox-group [formField]="demoForm.fallbacks" [keepUnrenderedValues]="keepUnrenderedValues()">
        <et-label>Fallback layouts</et-label>
        <et-checkbox-group-select-all label="All on this page" />
        @for (layout of visibleLayouts(); track layout) {
          <et-checkbox-option [value]="layout">{{ layout }}</et-checkbox-option>
        }
      </et-checkbox-group>

      <et-pagination [(page)]="page" [totalPages]="totalPages" />

      <output class="text-small">{{ demoForm().value() | json }}</output>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    RADIO_GROUP_IMPORTS,
    CHECKBOX_GROUP_IMPORTS,
    PAGINATION_IMPORTS,
    LabelDirective,
    FormField,
    JsonPipe,
    ProvideColorDirective,
  ],
})
export class RadioGroupPagedStorybookComponent {
  public keepUnrenderedValues = input(true);

  protected totalPages = Math.ceil(LAYOUTS.length / PAGE_SIZE);
  protected page = signal(1);
  protected visibleLayouts = computed(() => LAYOUTS.slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE));

  private formModel = signal<{ layout: string | null; fallbacks: string[] }>({ layout: null, fallbacks: [] });
  protected demoForm = form(this.formModel);
}
