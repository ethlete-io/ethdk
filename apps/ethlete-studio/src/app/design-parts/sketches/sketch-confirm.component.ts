import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, OverlayCloseDirective, TEXTAREA_IMPORTS } from '@ethlete/components';
import { injectSemanticColorTheme } from '@ethlete/core';
import { SKETCHES_LABELS } from '../../i18n/sketches-labels';

export type SketchConfirmText = {
  question: string;
  note: string;
  confirm: string;
  reason?: { label: string; placeholder: string };
};

@Component({
  selector: 'ethlete-sketch-confirm',
  template: `
    <div class="box-border flex w-80 flex-col gap-space-3 p-space-3 text-ui-sm">
      <div class="flex flex-col gap-space-1">
        <span class="font-ui-strong wrap-anywhere text-et-surface-text">{{ text().question }}</span>
        <span class="text-et-surface-text-muted">{{ text().note }}</span>
      </div>
      @if (text().reason; as reason) {
        <et-form-field>
          <et-label>{{ reason.label }}</et-label>
          <et-textarea [(value)]="written" [placeholder]="reason.placeholder" rows="3" data-sk-confirm-reason />
        </et-form-field>
      }
      <div class="flex justify-end gap-space-2">
        <button
          et-button
          etOverlayClose
          type="button"
          variant="outline"
          color="surface"
          size="xs"
          data-sk-confirm-cancel
        >
          {{ LABELS.cancel }}
        </button>
        <button
          [color]="destructive() ? errorTheme() : undefined"
          [disabled]="!ready()"
          (click)="confirm.emit(reason())"
          et-button
          type="button"
          variant="filled"
          size="xs"
          data-sk-confirm
        >
          {{ text().confirm }}
        </button>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, FORM_FIELD_IMPORTS, OverlayCloseDirective, TEXTAREA_IMPORTS],
})
export class SketchConfirmComponent {
  protected errorTheme = injectSemanticColorTheme('error');

  public text = input.required<SketchConfirmText>();

  public destructive = input(false);

  public confirm = output<string>();

  protected written = signal('');
  protected reason = computed(() => this.written().trim());
  protected ready = computed(() => !this.text().reason || this.reason() !== '');
  protected readonly LABELS = SKETCHES_LABELS.confirm;
}
