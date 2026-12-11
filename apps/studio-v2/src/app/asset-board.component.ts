import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { catchError, concatMap, EMPTY, finalize, from, last, tap } from 'rxjs';

export type ProductAsset = {
  path: string;
  kind: 'image' | 'svg' | 'font' | 'other';
  size: number;
  url: string;
  dimensions?: { width: number; height: number } | null;
  font: { family: string; weight: number; style: 'normal' | 'italic' } | null;
  users: string[];
};

export type SampleMediaGroup = {
  records: string | null;
  shapes: string[];
  consumers: { part: string; input: string }[];
  media: { path: string; kind: ProductAsset['kind']; size: number; url: string; cases: string[] }[];
};

export type AssetGroup = { name: string; derived: boolean; paths: string[] };

type AssetsReply = { assets: ProductAsset[]; groups?: AssetGroup[]; samples?: SampleMediaGroup[]; counter?: string };

const FONT_FILE = /\.(woff2?|ttf|otf)$/iu;

const sizeLabelOf = (bytes: number) =>
  bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';

const breakableNameOf = (path: string) => path.replace(/([/\-._])/gu, '$1\u200B');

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
        {{ counter() }}
      </span>
    </div>
    <ng-template #preview let-asset>
      @if (asset.kind === 'other') {
        <div class="flex h-32 items-center justify-center rounded-sm bg-et-surface-background">
          <span class="font-code text-ui-sm text-et-surface-text-muted">{{ extensionOf(asset.path) }}</span>
        </div>
      } @else {
        <div
          class="grid h-32 grid-cols-2 overflow-hidden rounded-sm border border-et-surface-border"
          data-asset-preview
        >
          <div class="flex min-w-0 items-center justify-center bg-et-surface-background p-space-2">
            <img [src]="asset.url" [alt]="asset.path" class="max-h-full max-w-full object-contain" loading="lazy" />
          </div>
          <div class="flex min-w-0 items-center justify-center bg-et-surface-text p-space-2">
            <img [src]="asset.url" class="max-h-full max-w-full object-contain" alt="" loading="lazy" />
          </div>
        </div>
      }
    </ng-template>
    @if (error()) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert" data-asset-error>{{ error() }}</p>
    }
    @if (samples().length) {
      <section class="flex flex-col gap-space-3" data-asset-section="sample">
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Beispiel</h3>
        <p class="m-0 text-ui-xs text-et-surface-text-muted">
          Aus sample-data/: Im echten Produkt kommen diese Inhalte aus API oder CMS.
        </p>
        @for (group of samples(); track group.records) {
          <div [attr.data-sample-records]="group.records ?? ''" class="flex flex-col gap-space-2" data-sample-group>
            <div class="flex flex-col text-ui-xs text-et-surface-text-muted">
              @if (group.records) {
                <span class="font-code text-ui-sm text-et-surface-text">
                  {{ group.records }}.ts{{ group.shapes.length ? ' · ' + group.shapes.join(', ') : '' }}
                </span>
                <span data-sample-consumers>
                  @if (group.consumers.length) {
                    Eingabe von:
                    @for (consumer of group.consumers; track consumer.part + consumer.input; let last = $last) {
                      {{ consumer.part }} ({{ consumer.input }}){{ last ? '' : ', ' }}
                    }
                  } @else {
                    Kein Teil nimmt diese Datensätze laut parts.json.
                  }
                </span>
              } @else {
                <span class="text-ui-sm text-et-surface-text">Von keinem Datensatz importiert</span>
              }
            </div>
            <div class="grid max-w-240 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-space-4">
              @for (media of group.media; track media.path) {
                <article
                  [attr.data-sample-path]="media.path"
                  class="flex flex-col gap-space-2 rounded-md border border-et-surface-border p-space-3"
                  data-sample-media
                >
                  <ng-container *ngTemplateOutlet="preview; context: { $implicit: media }" />
                  <div class="flex items-baseline justify-between gap-space-2">
                    <span [title]="media.path" class="min-w-0 font-code text-ui-xs text-et-surface-text">
                      {{ BREAKABLE_NAME_OF(media.path) }}
                    </span>
                    <span class="shrink-0 text-ui-xs text-et-surface-text-muted tabular-nums">
                      {{ SIZE_OF(media.size) }}
                    </span>
                  </div>
                  @if (media.cases.length) {
                    <span class="text-ui-xs text-et-surface-text-muted">Datensatz: {{ media.cases.join(', ') }}</span>
                  }
                </article>
              }
            </div>
          </div>
        }
      </section>
    }
    <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text" data-asset-section="fixed">Fest</h3>
    @if (list.hasValue() && !assets().length) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" data-asset-empty>Der assets-Ordner ist leer.</p>
    }
    <div class="grid max-w-240 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-space-4">
      @for (family of fontFamilies(); track family.family) {
        <article
          [attr.data-asset-family]="family.family"
          class="col-span-full flex flex-col gap-space-3 rounded-md border border-et-surface-border p-space-3"
          data-asset-font-family
        >
          <div class="flex items-baseline justify-between gap-space-2">
            <span
              [style.font-family]="'&quot;' + family.family + '&quot;'"
              class="text-ui-lg text-et-surface-text"
              data-asset-font-sample
            >
              {{ family.family }} · Franz jagt im Taxi quer durch Bayern
            </span>
            <span class="shrink-0 text-ui-xs text-et-surface-text-muted">
              {{ family.files.length }} {{ family.files.length === 1 ? 'Schnitt' : 'Schnitte' }}
            </span>
          </div>
          <ul class="m-0 flex list-none flex-col gap-space-2 p-0">
            @for (asset of family.files; track asset.path) {
              <li
                [attr.data-asset-path]="asset.path"
                class="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-baseline gap-space-3 border-t border-et-surface-border pt-space-2"
                data-asset
              >
                <span
                  [style.font-family]="'&quot;' + family.family + '&quot;'"
                  [style.font-weight]="asset.font?.weight"
                  [style.font-style]="asset.font?.style"
                  class="text-ui-md text-et-surface-text"
                >
                  {{ asset.font?.weight }} {{ asset.font?.style === 'italic' ? 'kursiv' : 'normal' }}
                </span>
                <span class="flex min-w-0 flex-col gap-space-1">
                  <span [title]="asset.path" class="font-code text-ui-xs text-et-surface-text" data-asset-name>
                    {{ BREAKABLE_NAME_OF(asset.path) }}
                    <span class="text-et-surface-text-muted"> · {{ SIZE_OF(asset.size) }}</span>
                  </span>
                  <span class="text-ui-xs text-et-surface-text-muted" data-asset-users>
                    {{ asset.users.length ? 'Kommt vor in: ' + asset.users.join(', ') : 'Nirgends verwendet' }}
                  </span>
                </span>
                <button
                  [disabled]="busy()"
                  [attr.aria-label]="asset.path + ' ersetzen'"
                  (click)="fontReplaceInput.click()"
                  et-button
                  type="button"
                  size="sm"
                  variant="outline"
                  color="surface"
                  data-asset-replace
                >
                  Ersetzen
                </button>
                <input #fontReplaceInput (change)="upload(fontReplaceInput, asset.path)" class="hidden" type="file" />
              </li>
            }
          </ul>
        </article>
      }
      @for (group of sizeGroups(); track group.name) {
        <article
          [attr.data-asset-group]="group.name"
          class="flex flex-col gap-space-2 rounded-md border border-et-surface-border p-space-3"
          data-asset-size-group
        >
          <ng-container *ngTemplateOutlet="preview; context: { $implicit: group.files[0] }" />
          <div class="flex items-baseline justify-between gap-space-2">
            <span [title]="group.name" class="min-w-0 font-code text-ui-xs text-et-surface-text" data-asset-name>
              {{ BREAKABLE_NAME_OF(group.name) }}
            </span>
            <span class="shrink-0 text-ui-xs text-et-surface-text-muted">{{ group.files.length }} Größen</span>
          </div>
          <span class="text-ui-xs text-et-surface-text-muted" data-asset-derived>abgeleitet aus Dateinamen</span>
          <ul class="m-0 flex list-none flex-col gap-space-1 p-0">
            @for (asset of group.files; track asset.path) {
              <li
                [attr.data-asset-path]="asset.path"
                class="flex flex-wrap items-baseline justify-between gap-space-2 text-ui-xs text-et-surface-text"
                data-asset
                data-asset-size
              >
                <span [title]="asset.path" class="font-code whitespace-nowrap">
                  {{ asset.dimensions ? asset.dimensions.width + ' × ' + asset.dimensions.height + ' px' : asset.path }}
                </span>
                <span class="flex items-baseline gap-space-2 whitespace-nowrap text-et-surface-text-muted tabular-nums">
                  {{ SIZE_OF(asset.size) }}
                  <button
                    [disabled]="busy()"
                    [attr.aria-label]="asset.path + ' ersetzen'"
                    (click)="sizeReplaceInput.click()"
                    et-button
                    type="button"
                    size="sm"
                    variant="outline"
                    color="surface"
                    data-asset-replace
                  >
                    Ersetzen
                  </button>
                  <input #sizeReplaceInput (change)="upload(sizeReplaceInput, asset.path)" class="hidden" type="file" />
                </span>
              </li>
            }
          </ul>
          <div class="flex flex-col text-ui-xs text-et-surface-text-muted" data-asset-users>
            {{ group.users.length ? 'Kommt vor in: ' + group.users.join(', ') : 'Nirgends verwendet' }}
          </div>
        </article>
      }
      @for (asset of otherAssets(); track asset.path) {
        <article
          [attr.data-asset-path]="asset.path"
          class="flex flex-col gap-space-2 rounded-md border border-et-surface-border p-space-3"
          data-asset
        >
          <ng-container *ngTemplateOutlet="preview; context: { $implicit: asset }" />
          <div class="flex items-baseline justify-between gap-space-2">
            <span [title]="asset.path" class="min-w-0 font-code text-ui-xs text-et-surface-text" data-asset-name>
              {{ BREAKABLE_NAME_OF(asset.path) }}
            </span>
            <span class="shrink-0 text-ui-xs text-et-surface-text-muted tabular-nums">{{ SIZE_OF(asset.size) }}</span>
          </div>
          <div class="flex flex-col text-ui-xs text-et-surface-text-muted" data-asset-users>
            @if (asset.users.length) {
              <span>Kommt vor in:</span>
              <ul class="m-0 list-none p-0">
                @for (user of asset.users; track user) {
                  <li>{{ user }}</li>
                }
              </ul>
            } @else {
              Nirgends verwendet
            }
          </div>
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
  imports: [BUTTON_IMPORTS, NgTemplateOutlet],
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

  protected fontFamilies = computed(() => {
    const families = new Map<string, ProductAsset[]>();
    for (const asset of this.assets())
      if (asset.font) families.set(asset.font.family, [...(families.get(asset.font.family) ?? []), asset]);

    return [...families].map(([family, files]) => ({
      family,
      files: [...files].sort((a, b) => (a.font?.weight ?? 0) - (b.font?.weight ?? 0) || a.path.localeCompare(b.path)),
    }));
  });
  protected counter = computed(() => this.list.value()?.counter ?? this.assets().length + ' fest');
  protected samples = computed(() => this.list.value()?.samples ?? []);
  protected sizeGroups = computed(() => {
    const byPath = new Map(this.assets().map((asset) => [asset.path, asset]));

    return (this.list.value()?.groups ?? [])
      .filter(({ derived }) => derived)
      .map(({ name, paths }) => {
        const files = paths
          .map((path) => byPath.get(path))
          .filter((asset): asset is ProductAsset => !!asset)
          .sort((a, b) => (b.dimensions?.width ?? 0) - (a.dimensions?.width ?? 0));

        return { name, files, users: [...new Set(files.flatMap((asset) => asset.users))] };
      });
  });
  protected otherAssets = computed(() => {
    const grouped = new Set(this.sizeGroups().flatMap(({ files }) => files.map(({ path }) => path)));

    return this.assets().filter((asset) => !asset.font && !grouped.has(asset.path));
  });

  protected readonly SIZE_OF = sizeLabelOf;
  protected readonly BREAKABLE_NAME_OF = breakableNameOf;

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
