import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, SCROLLABLE_IMPORTS } from '@ethlete/components';
import { dataFieldWidthOf } from './data-field-width';
import { PLACEHOLDER_COLOUR } from './picture-placeholder';
import { rowCountLabelOf } from './row-count-label';
import { injectMediaQueryIsMatched } from '@ethlete/core';
import { aspectRatioOf, isVideoFile } from './studio-image';
import { DataRow, ProductDataSet, ProductImage } from './studio-state';
import { BoardView, principleIdOf, START_PAGE_ID, usedDataSetsOf, useLabelOf } from './explorer-tree';

export type ImageSwap = { id: string; file: File };

export type DataRowsEdit = { id: string; rows: DataRow[] };

@Component({
  selector: 'et-part-board',
  template: `
    <div class="flex flex-col gap-6 p-6" data-part-board>
      @if (view() === 'bilder') {
        <section class="flex flex-col gap-3" data-image-list>
          <h2 class="m-0 text-xl font-semibold">Bilder</h2>
          @for (image of images(); track image.id) {
            <div
              #item
              [attr.data-image-entry]="image.id"
              [attr.aria-current]="selected() === image.id ? 'true' : null"
              [attr.data-image-state]="image.file ? 'real' : 'placeholder'"
              class="flex items-center gap-4 border-b border-et-surface-border pb-3"
            >
              <div
                [style.aspect-ratio]="ASPECT_RATIO_OF(image.aspect) ?? '1 / 1'"
                [style.background-color]="imageUrls()[image.id] ? null : PLACEHOLDER_COLOUR"
                class="flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-md"
              >
                @if (imageUrls()[image.id]; as url) {
                  @if (IS_VIDEO(url)) {
                    <video
                      [src]="url"
                      [attr.aria-label]="image.label"
                      [muted]="true"
                      [autoplay]="!REDUCED_MOTION"
                      [class.object-contain]="image.fit === 'contain'"
                      [class.object-cover]="image.fit !== 'contain'"
                      class="size-full"
                      loop
                      playsinline
                    ></video>
                  } @else {
                    <img
                      [src]="url"
                      [alt]="image.label"
                      [class.object-contain]="image.fit === 'contain'"
                      [class.object-cover]="image.fit !== 'contain'"
                      class="size-full"
                    />
                  }
                }
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="flex flex-wrap items-baseline gap-2">
                  <span class="font-semibold">{{ image.label || image.id }}</span>
                  <span class="text-sm text-et-surface-text-muted">{{ image.purpose }} {{ image.aspect }}</span>
                  <span [class.font-semibold]="!image.file" class="text-sm" data-image-badge>{{
                    image.file ? (IS_VIDEO(image.file) ? 'Echtes Video' : 'Echtes Bild') : 'Platzhalter'
                  }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-sm text-et-surface-text-muted">
                  <span>Verwendet auf:</span>
                  @for (use of image.uses; track use.pageId + use.sectionId) {
                    <span>{{ USE_LABEL_OF(use) }}{{ use.count > 1 ? ' (' + use.count + ')' : '' }}</span>
                  }
                </div>
              </div>
              <input
                #fileInput
                [attr.data-image-file]="image.id"
                (change)="picked(image.id, fileInput)"
                class="hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              />
              <button (click)="fileInput.click()" et-button type="button" size="sm" variant="outline">
                {{ image.file ? 'Datei ersetzen' : 'Bild oder Video wählen' }}
              </button>
            </div>
          } @empty {
            <span class="text-sm text-et-surface-text-muted">Keine Seite zeigt bisher ein Bild.</span>
          }
        </section>
      }
      @if (view() === 'daten') {
        <section class="flex flex-col gap-3" data-data-list>
          <h2 class="m-0 text-xl font-semibold">Daten</h2>
          <span class="text-sm text-et-surface-text-muted"
            >Dummy-Daten für Inhalte, die später vom Server kommen. Eine Änderung gilt überall, wo sie verwendet
            werden.</span
          >
          @for (set of usedDataSets(); track set.id) {
            <div
              #item
              [attr.data-data-entry]="set.id"
              [attr.aria-current]="selected() === set.id ? 'true' : null"
              class="flex flex-col gap-2 border-b border-et-surface-border pb-3"
            >
              <div class="flex flex-wrap items-baseline gap-2">
                <span class="font-semibold">{{ set.name }}</span>
                <span class="text-sm text-et-surface-text-muted">{{ ROW_COUNT_LABEL_OF(set.rows.length) }}</span>
                @if (set.source) {
                  <span class="text-sm text-et-surface-text-muted">Später aus: {{ set.source }}</span>
                }
              </div>
              @let fields = fieldsOf(set);
              <et-scrollable renderMasks="false" renderScrollbars scrollableClass="scroll-pl-56 scroll-pr-32">
                <table class="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      @for (field of fields; track field.key) {
                        <th
                          [class]="field.isRowName ? STUCK_START : ''"
                          class="px-1 py-1 text-left font-normal text-et-surface-text-muted"
                        >
                          {{ field.label }}
                        </th>
                      }
                      <th [class]="STUCK_END"></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (row of set.rows; track $index; let rowIndex = $index) {
                      <tr [attr.data-data-row]="rowIndex">
                        @for (field of fields; track field.key) {
                          <td [class]="field.isRowName ? STUCK_START : ''" class="px-1 py-0.5">
                            @if (field.isFixed) {
                              <span
                                [attr.data-data-cell]="rowIndex + ':' + field.key"
                                class="whitespace-nowrap text-et-surface-text-muted"
                                >{{ row[field.key] }}</span
                              >
                            } @else {
                              <et-form-field [class]="field.width" size="sm">
                                <et-input
                                  [value]="row[field.key] ?? ''"
                                  [aria-label]="field.label + ', Zeile ' + (rowIndex + 1)"
                                  [attr.data-data-cell]="rowIndex + ':' + field.key"
                                  (valueChange)="cellEdited({ rowIndex, key: field.key, value: $event })"
                                  (focusout)="cellCommitted(set, { rowIndex, key: field.key })"
                                />
                              </et-form-field>
                            }
                          </td>
                        }
                        <td [class]="STUCK_END" class="w-0 px-1 py-0.5">
                          <button
                            (click)="removeRow(set, rowIndex)"
                            et-button
                            type="button"
                            size="xs"
                            variant="transparent"
                          >
                            Entfernen
                          </button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </et-scrollable>
              <button (click)="addRow(set)" class="self-start" et-button type="button" size="sm" variant="outline">
                Zeile hinzufügen
              </button>
            </div>
          } @empty {
            <span class="text-sm text-et-surface-text-muted">Keine Seite zeigt bisher Serverdaten.</span>
          }
        </section>
      }
      @if (view() === 'grundsaetze') {
        <section class="flex flex-col gap-3" data-principle-list>
          <h2 class="m-0 text-xl font-semibold">Grundsätze</h2>
          <span class="text-sm text-et-surface-text-muted"
            >Was du für das ganze Produkt festgelegt hast. Jede neue Sitzung des Agents bekommt diese Liste.</span
          >
          @for (principle of principles(); track principle; let index = $index) {
            <div
              #item
              [attr.data-principle-entry]="PRINCIPLE_ID_OF(index)"
              [attr.aria-current]="selected() === PRINCIPLE_ID_OF(index) ? 'true' : null"
              class="flex items-center gap-4 border-b border-et-surface-border pb-3"
            >
              <span class="min-w-0 flex-1">{{ principle }}</span>
              <button (click)="principleRemove.emit(principle)" et-button type="button" size="xs" variant="transparent">
                Entfernen
              </button>
            </div>
          } @empty {
            <span class="text-sm text-et-surface-text-muted">Noch kein Grundsatz.</span>
          }
        </section>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, SCROLLABLE_IMPORTS],
  host: {
    class: 'block min-h-0 flex-1 overflow-auto bg-et-surface-background text-et-surface-text',
  },
})
export class PartBoardComponent {
  protected REDUCED_MOTION = injectMediaQueryIsMatched('(prefers-reduced-motion: reduce)');
  public view = input.required<BoardView>();
  public selected = input<string | null>(null);

  public images = input<readonly ProductImage[]>([]);
  public imageUrls = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  public principles = input<readonly string[]>([]);
  public principleRemove = output<string>();
  public swap = output<ImageSwap>();
  public rows = output<DataRowsEdit>();
  private items = viewChildren('item', { read: ElementRef<HTMLElement> });
  protected readonly IS_VIDEO = isVideoFile;
  protected usedDataSets = computed(() => usedDataSetsOf(this.dataSets()));

  protected readonly ASPECT_RATIO_OF = aspectRatioOf;
  protected readonly PLACEHOLDER_COLOUR = PLACEHOLDER_COLOUR;
  protected readonly ROW_COUNT_LABEL_OF = rowCountLabelOf;
  protected readonly STUCK_START = 'sticky left-0 z-1 bg-et-surface-background';
  protected readonly STUCK_END = 'sticky right-0 z-1 bg-et-surface-background';
  protected readonly USE_LABEL_OF = useLabelOf;
  public readonly START_PAGE_ID = START_PAGE_ID;
  protected readonly PRINCIPLE_ID_OF = principleIdOf;

  private draft: { rowIndex: number; key: string; value: string } | null = null;

  constructor() {
    afterRenderEffect(() => {
      const id = this.selected();
      this.view();
      if (id) this.revealSelected();
    });
  }

  public revealSelected() {
    this.items()
      .find(({ nativeElement }) => nativeElement.ariaCurrent === 'true')
      ?.nativeElement.scrollIntoView({ block: 'start' });
  }

  protected picked(id: string, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) this.swap.emit({ id, file });
  }

  protected fieldsOf(set: ProductDataSet) {
    const rowName = Object.keys(set.fields).find((key) => key !== 'id');

    return Object.entries(set.fields).map(([key, label]) => ({
      key,
      label,
      isFixed: key === 'id' && Boolean(set.entries),
      isRowName: key === rowName,
      width: dataFieldWidthOf(set.rows.map((row) => row[key])),
    }));
  }

  protected cellEdited(draft: { rowIndex: number; key: string; value: string }) {
    this.draft = draft;
  }

  protected cellCommitted(set: ProductDataSet, cell: { rowIndex: number; key: string }) {
    const { draft } = this;
    if (!draft || draft.rowIndex !== cell.rowIndex || draft.key !== cell.key) return;
    this.draft = null;
    this.rows.emit({
      id: set.id,
      rows: set.rows.map((row, index) => (index === cell.rowIndex ? { ...row, [cell.key]: draft.value } : row)),
    });
  }

  protected addRow(set: ProductDataSet) {
    this.rows.emit({
      id: set.id,
      rows: [...set.rows, Object.fromEntries(Object.keys(set.fields).map((key) => [key, '']))],
    });
  }

  protected removeRow(set: ProductDataSet, rowIndex: number) {
    this.rows.emit({ id: set.id, rows: set.rows.filter((_, index) => index !== rowIndex) });
  }
}
