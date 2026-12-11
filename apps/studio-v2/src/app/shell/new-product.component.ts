import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, TOOLTIP_IMPORTS } from '@ethlete/components';
import { EMPTY, catchError, finalize, tap } from 'rxjs';

type BaseChoice = 'sdk' | 'none';

const INPUT_CLASS =
  'box-border min-w-0 flex-1 rounded-control-sm border border-et-surface-border bg-et-surface-background px-space-2 font-ui text-ui-sm text-et-surface-text outline-none focus-visible:shadow-[0_0_0_1.5px_var(--focus-ring)]';

/** The rail's "+" button and the dialog that creates a product with its name and its base. */
@Component({
  selector: 'et-new-product',
  template: `
    <button
      (click)="dialog.showModal()"
      class="my-0.5 size-9 border-0 p-0 font-ui-strong text-ui-md text-et-surface-text-muted"
      etTooltip="Neues Produkt"
      placement="right"
      et-button
      type="button"
      variant="transparent"
      color="surface"
      size="sm"
      aria-label="Neues Produkt"
      data-new-product
    >
      +
    </button>
    <dialog
      #dialog
      class="m-auto box-border w-120 max-w-[90vw] flex-col gap-space-3 rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-4 text-et-surface-text open:flex backdrop:bg-et-surface-background/80"
      aria-labelledby="et-new-product-title"
      data-new-product-dialog
    >
      <h3 id="et-new-product-title" class="m-0 font-ui-strong text-ui-md">Neues Produkt</h3>
      <label class="flex flex-col gap-space-1">
        <span class="font-ui-strong text-ui-sm">Name</span>
        <input
          #field
          [value]="name()"
          [class]="INPUT_CLASS"
          (input)="name.set(field.value)"
          placeholder="z. B. shop"
          data-new-product-name
        />
      </label>
      <fieldset class="m-0 flex flex-col gap-space-2 border-0 p-0">
        <legend class="mb-space-1 p-0 font-ui-strong text-ui-sm">Base</legend>
        <label class="flex items-start gap-space-2 text-ui-sm">
          <input
            [checked]="base() === 'sdk'"
            (change)="base.set('sdk')"
            class="mt-0.5"
            type="radio"
            name="new-product-base"
            value="sdk"
            data-new-product-base="sdk"
          />
          <span class="flex flex-col">
            <span class="font-ui-strong">Ethlete SDK</span>
            <span class="text-ui-xs text-et-surface-text-muted">
              Das Produkt baut auf den SDK-Komponenten und dem SDK-Theming auf; die SDK-Regeln gelten.
            </span>
          </span>
        </label>
        <label class="flex items-start gap-space-2 text-ui-sm">
          <input
            [checked]="base() === 'none'"
            (change)="base.set('none')"
            class="mt-0.5"
            type="radio"
            name="new-product-base"
            value="none"
            data-new-product-base="none"
          />
          <span class="flex flex-col">
            <span class="font-ui-strong">Keine Base</span>
            <span class="text-ui-xs text-et-surface-text-muted">
              Das Produkt hat eigene Bausteine; es gelten nur die Produktregeln.
            </span>
          </span>
        </label>
      </fieldset>
      @if (error()) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert" data-new-product-error>{{ error() }}</p>
      }
      <div class="flex justify-end gap-space-1">
        <button (click)="dialog.close()" et-button type="button" size="sm" variant="transparent" color="surface">
          Abbrechen
        </button>
        <button
          [disabled]="busy() || !name().trim()"
          (click)="create(dialog)"
          et-button
          type="button"
          size="sm"
          data-new-product-create
        >
          Anlegen
        </button>
      </div>
    </dialog>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, TOOLTIP_IMPORTS],
  host: { class: 'contents' },
})
export class NewProductComponent {
  private http = inject(HttpClient);

  public add = output<string>();

  protected readonly INPUT_CLASS = INPUT_CLASS;
  protected name = signal('');
  protected base = signal<BaseChoice>('sdk');
  protected busy = signal(false);
  protected error = signal('');

  protected create(dialog: HTMLDialogElement) {
    const name = this.name().trim();
    this.busy.set(true);
    this.error.set('');
    this.http
      .post('/api/product', { name, base: this.base() === 'sdk' ? 'sdk' : null })
      .pipe(
        tap(() => {
          this.name.set('');
          dialog.close();
          this.add.emit(name);
        }),
        catchError((failure: HttpErrorResponse) => {
          this.error.set((failure.error as { reason?: string } | null)?.reason ?? 'Das hat nicht geklappt.');

          return EMPTY;
        }),
        finalize(() => this.busy.set(false)),
      )
      .subscribe();
  }
}
