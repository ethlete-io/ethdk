import { Component, DestroyRef, inject, ViewEncapsulation } from '@angular/core';
import { FORM_FIELD_TOKEN, HintComponentBase } from './headless';

/**
 * Supplies help text that a form field can reference in its control's accessible description.
 */
@Component({
  selector: 'et-hint',
  template: '<ng-content />',
  styleUrl: './hint.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class HintComponent implements HintComponentBase {
  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);

  constructor() {
    this.formField?.registerHint(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterHint(this));
  }
}
