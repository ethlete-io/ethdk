import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, TOOLTIP_IMPORTS } from '@ethlete/components';
import { EMPTY, catchError, finalize, tap } from 'rxjs';

type SdkCheckoutsView = { checkouts: string[]; current: string | null; running: string | null; restarts?: boolean };

type SdkCheckoutsAction =
  | { action: 'add'; folder: string }
  | { action: 'pick'; checkout: string | null }
  | { action: 'forget'; checkout: string };

declare global {
  interface Window {
    studioV2?: { pickFolder: () => Promise<string | null> };
  }
}

const folderNameOf = (path: string) => path.split(/[\\/]/u).filter(Boolean).pop() ?? path;

/** The rail's "SDK" button and the dialog that lists the user's SDK checkouts, adds one and picks the one this product uses. */
@Component({
  selector: 'et-sdk-checkouts',
  template: `
    <button
      (click)="dialog.showModal()"
      class="my-0.5 size-9 border-0 p-0 font-ui-strong text-ui-xs text-et-surface-text-muted"
      etTooltip="SDK-Checkouts"
      placement="right"
      et-button
      type="button"
      variant="transparent"
      color="surface"
      size="sm"
      aria-label="SDK-Checkouts"
      data-sdk-checkouts
    >
      SDK
    </button>
    <dialog
      #dialog
      class="m-auto box-border w-140 max-w-[90vw] flex-col gap-space-3 rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-4 text-et-surface-text open:flex"
      aria-labelledby="et-sdk-checkouts-title"
      data-sdk-checkouts-dialog
    >
      <h3 id="et-sdk-checkouts-title" class="m-0 font-ui-strong text-ui-md">SDK-Checkouts</h3>
      @if (restarting()) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted" role="status" data-sdk-checkouts-loading>
          Studio lädt mit dem neuen SDK-Checkout …
        </p>
      } @else {
        <ul class="m-0 flex list-none flex-col gap-space-1 p-0" data-sdk-checkouts-list>
          @for (checkout of checkouts(); track checkout) {
            @let active = checkout === current();
            <li
              [attr.data-sdk-checkout]="checkout"
              [attr.aria-current]="active ? 'true' : null"
              class="flex items-center gap-space-2 rounded-control-sm border border-et-surface-border px-space-2 py-space-1"
            >
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate font-ui-strong text-ui-sm">{{ FOLDER_NAME_OF(checkout) }}</span>
                <span class="truncate text-ui-xs text-et-surface-text-muted">{{ checkout }}</span>
              </span>
              @if (active) {
                <span class="text-ui-xs text-et-surface-text-muted">aktiv</span>
              } @else {
                <button
                  [disabled]="busy()"
                  (click)="send({ action: 'pick', checkout })"
                  et-button
                  type="button"
                  size="sm"
                  variant="outline"
                  color="surface"
                >
                  Verwenden
                </button>
              }
              <button
                [disabled]="busy()"
                (click)="send({ action: 'forget', checkout })"
                et-button
                type="button"
                size="sm"
                variant="transparent"
                color="surface"
              >
                Entfernen
              </button>
            </li>
          } @empty {
            <li class="text-ui-sm text-et-surface-text-muted">Noch kein SDK-Checkout.</li>
          }
        </ul>
        @if (current()) {
          <div>
            <button
              [disabled]="busy()"
              (click)="send({ action: 'pick', checkout: null })"
              et-button
              type="button"
              size="sm"
              variant="transparent"
              color="surface"
            >
              Ohne SDK-Checkout arbeiten
            </button>
          </div>
        }
        <div class="flex gap-space-1">
          <input
            #field
            [value]="draft()"
            (input)="draft.set(field.value)"
            class="box-border min-w-0 flex-1 rounded-control-sm border border-et-surface-border bg-et-surface-background px-space-2 font-ui text-ui-sm text-et-surface-text outline-none focus-visible:shadow-[0_0_0_1.5px_var(--focus-ring)]"
            placeholder="Pfad zum SDK-Checkout"
            aria-label="Pfad zum SDK-Checkout"
            data-sdk-checkouts-path
          />
          @if (CAN_PICK_FOLDER) {
            <button
              [disabled]="busy()"
              (click)="pickFolder()"
              et-button
              type="button"
              size="sm"
              variant="outline"
              color="surface"
            >
              Ordner wählen …
            </button>
          }
          <button
            [disabled]="busy() || !draft().trim()"
            (click)="send({ action: 'add', folder: draft() })"
            et-button
            type="button"
            size="sm"
            data-sdk-checkouts-add
          >
            Hinzufügen
          </button>
        </div>
        @if (error()) {
          <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert">{{ error() }}</p>
        }
        <div>
          <button (click)="dialog.close()" et-button type="button" size="sm" variant="transparent" color="surface">
            Schließen
          </button>
        </div>
      }
    </dialog>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, TOOLTIP_IMPORTS],
  host: { class: 'contents' },
})
export class SdkCheckoutsComponent {
  private http = inject(HttpClient);
  private document = inject(DOCUMENT);
  private bridge = this.document.defaultView?.studioV2;
  private view = httpResource<SdkCheckoutsView>(() => '/api/sdk-checkouts');

  protected readonly FOLDER_NAME_OF = folderNameOf;
  protected readonly CAN_PICK_FOLDER = typeof this.bridge?.pickFolder === 'function';
  protected checkouts = computed(() => this.view.value()?.checkouts ?? []);
  protected current = computed(() => this.view.value()?.current ?? null);
  protected draft = signal('');
  protected busy = signal(false);
  protected restarting = signal(false);
  protected error = signal('');

  protected pickFolder() {
    void this.bridge?.pickFolder().then((folder) => folder && this.draft.set(folder));
  }

  protected send(body: SdkCheckoutsAction) {
    this.busy.set(true);
    this.error.set('');
    this.http
      .post<SdkCheckoutsView>('/api/sdk-checkouts', body)
      .pipe(
        tap((view) => {
          this.draft.set('');
          this.view.set(view);
          this.restarting.set(!!view.restarts);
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
