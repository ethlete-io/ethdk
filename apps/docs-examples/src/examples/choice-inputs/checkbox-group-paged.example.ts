import { Component, computed, signal, ViewEncapsulation } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { CHECKBOX_GROUP_IMPORTS, FORM_FIELD_IMPORTS, PAGINATION_IMPORTS } from '@ethlete/components';

const PAGE_SIZE = 3;
const LAYOUTS = ['Main stage', 'Split screen', 'Player cam', 'Scoreboard', 'Replay', 'Interview'];

@Component({
  selector: 'app-checkbox-group-paged-example',
  template: `
    <et-checkbox-group [formField]="streamForm.layouts" keepUnrenderedValues>
      <et-label>Layouts</et-label>
      @for (layout of currentPage(); track layout) {
        <et-checkbox-option [value]="layout">{{ layout }}</et-checkbox-option>
      }
    </et-checkbox-group>
    <et-pagination [(page)]="page" [totalPages]="totalPages" />
    <p>Selected: {{ streamForm.layouts().value().join(', ') || 'none' }}</p>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [FORM_FIELD_IMPORTS, CHECKBOX_GROUP_IMPORTS, PAGINATION_IMPORTS, FormField],
})
export class CheckboxGroupPagedExampleComponent {
  protected page = signal(1);
  protected totalPages = Math.ceil(LAYOUTS.length / PAGE_SIZE);
  protected currentPage = computed(() => LAYOUTS.slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE));

  private model = signal<{ layouts: string[] }>({ layouts: [] });

  protected streamForm = form(this.model);
}
