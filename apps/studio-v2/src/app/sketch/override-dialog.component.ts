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

/** The "Überschreiben" button of an inherited SDK component and the dialog that names its foundations and asks why. */
@Component({
  selector: 'et-override-dialog',
  template: `
    <button (click)="show()" et-button type="button" size="sm" variant="outline" color="surface" data-override>
      Überschreiben
    </button>
    <dialog
      #dialog
      (close)="draft.set('')"
      class="m-auto box-border w-120 max-w-[90vw] flex-col gap-space-3 rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-4 text-et-surface-text open:flex"
      aria-labelledby="et-override-title"
      data-override-dialog
    >
      <h3 id="et-override-title" class="m-0 font-ui-strong text-ui-md">{{ part() }} überschreiben</h3>
      @if (foundations().length) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted" data-override-foundations>
          {{ className() }} liest {{ foundations().join(' und ') }}. Reicht eine Änderung dort, ändere zuerst die
          Foundation.
        </p>
      }
      <textarea
        #field
        [value]="draft()"
        (input)="draft.set(field.value)"
        class="box-border min-h-24 w-full resize-y rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-2 font-ui text-ui-sm text-et-surface-text outline-none focus-visible:shadow-[0_0_0_1.5px_var(--focus-ring)]"
        aria-label="Grund"
        placeholder="Warum reicht das SDK hier nicht?"
        data-override-reason
      ></textarea>
      @if (refusal()) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted" role="status" data-override-refusal>{{ refusal() }}</p>
      }
      <div class="flex gap-space-1">
        <button (click)="override.emit(draft())" et-button type="button" size="sm" data-override-confirm>
          Überschreiben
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
export class OverrideDialogComponent {
  private injector = inject(Injector);
  public part = input.required<string>();
  public className = input.required<string>();
  public foundations = input<string[]>([]);
  public refusal = input<string | null>(null);

  public override = output<string>();
  private dialogElement = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected draft = signal('');

  protected show() {
    afterNextRender(() => this.dialogElement().nativeElement.showModal(), { injector: this.injector });
  }
}
