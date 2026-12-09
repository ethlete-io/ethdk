import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';

/** The "Verwerfen" button of a sub-sketch and the dialog that asks for the reason, prefilled with the open round note, else the newest note. */
@Component({
  selector: 'et-discard-dialog',
  template: `
    <button (click)="show()" et-button type="button" size="sm" variant="outline" color="surface" data-discard>
      Verwerfen
    </button>
    <dialog
      #dialog
      (close)="draft.set('')"
      class="m-auto box-border w-120 max-w-[90vw] flex-col gap-space-3 rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-4 text-et-surface-text open:flex"
      aria-labelledby="et-discard-title"
      data-discard-dialog
    >
      <h3 id="et-discard-title" class="m-0 font-ui-strong text-ui-md">{{ name() }} verwerfen</h3>
      <textarea
        #field
        [value]="draft()"
        (input)="draft.set(field.value)"
        class="box-border min-h-24 w-full resize-y rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-2 font-ui text-ui-sm text-et-surface-text outline-none focus-visible:shadow-[0_0_0_1.5px_var(--focus-ring)]"
        aria-label="Grund"
        data-discard-reason
      ></textarea>
      <div class="flex gap-space-1">
        <button [disabled]="!draft().trim()" (click)="confirm()" et-button type="button" size="sm" data-discard-confirm>
          Verwerfen
        </button>
        <button (click)="dialog.close()" et-button type="button" size="sm" variant="transparent" color="surface">
          Abbrechen
        </button>
      </div>
    </dialog>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'contents' },
})
export class DiscardDialogComponent {
  private injector = inject(Injector);
  public name = input.required<string>();
  public lastNote = input<string | null>(null);

  public discard = output<string>();
  private dialogElement = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected draft = signal('');

  protected show() {
    this.draft.set(this.lastNote() ?? '');
    // The field shows the prefill only after the next render; opening earlier paints it empty.
    afterNextRender(() => this.dialogElement().nativeElement.showModal(), { injector: this.injector });
  }

  protected confirm() {
    this.discard.emit(this.draft().trim());
    this.dialogElement().nativeElement.close();
  }
}
