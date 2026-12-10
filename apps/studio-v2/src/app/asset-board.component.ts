import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { catchError, concatMap, EMPTY, finalize, from, last, tap } from 'rxjs';

export type ProductAsset = {
  path: string;
  kind: 'image' | 'svg' | 'font' | 'other';
  size: number;
  url: string;
  font: { family: string; weight: number; style: 'normal' | 'italic' } | null;
  users: string[];
};

type AssetsReply = { assets: ProductAsset[] };

const FONT_FILE = /\.(woff2?|ttf|otf)$/iu;

const sizeLabelOf = (bytes: number) =>
  bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';

const uploadPathOf = (file: File) => (FONT_FILE.test(file.name) ? 'fonts/' + file.name : file.name);

@Component({
  selector: 'et-asset-board',
  template: `
    <div class="flex items-center gap-space-3">
      <button [disabled]="busy()" (click)="addInput.click()" et-button type="button" size="sm" variant="outline">
        Datei hinzufügen
      </button>
      <input #addInput (change)="upload(addInput, null)" class="hidden" type="file" multiple data-asset-add-input />
      <span class="text-ui-xs text-et-surface-text-muted">
        {{ assets().length }} {{ assets().length === 1 ? 'Datei' : 'Dateien' }} in assets/
      </span>
    </div>
    @if (error()) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert" data-asset-error>{{ error() }}</p>
    }
    @if (list.hasValue() && !assets().length) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" data-asset-empty>Der assets-Ordner ist leer.</p>
    }
    <div class="grid max-w-240 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-space-4">
      @for (asset of assets(); track asset.path) {
        <article
          [attr.data-asset-path]="asset.path"
          class="flex flex-col gap-space-2 rounded-md border border-et-surface-border p-space-3"
          data-asset
        >
          <div class="flex h-32 items-center justify-center overflow-hidden rounded-sm bg-et-surface-background">
            @switch (asset.kind) {
              @case ('font') {
                <span
                  [style.font-family]="asset.font ? '&quot;' + asset.font.family + '&quot;' : null"
                  [style.font-weight]="asset.font?.weight"
                  [style.font-style]="asset.font?.style"
                  class="px-space-3 text-center text-ui-lg text-et-surface-text"
                  data-asset-font-sample
                >
                  Franz jagt im Taxi quer durch Bayern
                </span>
              }
              @case ('other') {
                <span class="font-code text-ui-sm text-et-surface-text-muted">{{ extensionOf(asset.path) }}</span>
              }
              @default {
                <img [src]="asset.url" [alt]="asset.path" class="max-h-full max-w-full object-contain" loading="lazy" />
              }
            }
          </div>
          <div class="flex items-baseline justify-between gap-space-2">
            <span class="font-code text-ui-xs break-all text-et-surface-text" data-asset-name>{{ asset.path }}</span>
            <span class="shrink-0 text-ui-xs text-et-surface-text-muted tabular-nums">{{ SIZE_OF(asset.size) }}</span>
          </div>
          <p class="m-0 text-ui-xs text-et-surface-text-muted" data-asset-users>
            @if (asset.users.length) {
              Kommt vor in: {{ asset.users.join(', ') }}
            } @else {
              Nirgends verwendet
            }
          </p>
          <div>
            <button
              [disabled]="busy()"
              [attr.aria-label]="asset.path + ' ersetzen'"
              (click)="replaceInput.click()"
              et-button
              type="button"
              size="sm"
              variant="outline"
              color="surface"
              data-asset-replace
            >
              Ersetzen
            </button>
            <input #replaceInput (change)="upload(replaceInput, asset.path)" class="hidden" type="file" />
          </div>
        </article>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: {
    class: 'mb-space-4 flex flex-col gap-space-4',
    'data-asset-board': '',
  },
})
export class AssetBoardComponent {
  private http = inject(HttpClient);

  public product = input.required<string>();

  protected list = httpResource<AssetsReply>(() => this.urlOf(null));
  protected assets = computed(() => this.list.value()?.assets ?? []);
  protected busy = signal(false);
  protected error = signal('');

  protected readonly SIZE_OF = sizeLabelOf;

  protected extensionOf(path: string) {
    return path.includes('.') ? path.slice(path.lastIndexOf('.')) : path;
  }

  protected upload(field: HTMLInputElement, replacing: string | null) {
    const files = [...(field.files ?? [])];
    field.value = '';
    if (!files.length) return;

    this.busy.set(true);
    this.error.set('');
    from(replacing ? files.slice(0, 1) : files)
      .pipe(
        concatMap((file) => this.http.put<AssetsReply>(this.urlOf(replacing ?? uploadPathOf(file)), file)),
        last(),
        tap((reply) => this.list.set(reply)),
        catchError((failure: HttpErrorResponse) => {
          this.error.set((failure.error as { reason?: string } | null)?.reason ?? 'Das Hochladen hat nicht geklappt.');
          this.list.reload();

          return EMPTY;
        }),
        finalize(() => this.busy.set(false)),
      )
      .subscribe();
  }

  private urlOf(path: string | null) {
    const query = new URLSearchParams({ product: this.product() });
    if (path !== null) query.set('path', path);

    return '/api/product-assets?' + query.toString();
  }
}
