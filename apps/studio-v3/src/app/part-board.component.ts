import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, CardComponent, FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { injectRenderer, signalElementDimensions } from '@ethlete/core';
import { BoardPlaces, PartSize } from './canvas-layout';
import { cellColumnsOf, liveColumnsOf, naturalCellWidthOf } from './board-cells';
import {
  aspectRatioOf,
  placeholderStyleOf,
  FreeNode,
  firstPartOf,
  freeTreeOf,
  rowCountLabelOf,
  scopedCssOf,
  withDataRowsOf,
} from './free-section';
import { FreeSectionComponent } from './free-section.component';
import { DataRow, injectStudioBridge, PartRecord, ProductDataSet, ProductImage, SiteIcons } from './studio-bridge';
import {
  BoardAppearance,
  BoardEntry,
  BoardState,
  BoardView,
  pageNodeValueOf,
  principleIdOf,
  sectionNodeValueOf,
  START_PAGE_ID,
  statesOf,
  useLabelOf,
} from './explorer-tree';

export type ImageSwap = { id: string; file: File };

export type DataRowsEdit = { id: string; rows: DataRow[] };

type CellPreview = { nodes: FreeNode[]; css: string; scope: string; parts: PartRecord[] };

const STATE_LABELS: Record<BoardState, string> = {
  default: 'Standard',
  hover: 'Hover',
  focus: 'Fokus',
  disabled: 'Deaktiviert',
};

@Component({
  selector: 'et-part-board',
  template: `
    <div #root class="flex flex-col gap-6 p-6" data-part-board>
      @if (view() === 'teile') {
        <h2 class="m-0 text-xl font-semibold">Teile</h2>
        @for (entry of entries(); track entry.id) {
          <section
            #item
            [attr.data-board-part]="entry.id"
            [attr.aria-current]="selected() === entry.id ? 'true' : null"
            class="flex flex-col gap-3 border-b border-et-surface-border pb-6"
          >
            <div class="flex flex-wrap items-baseline gap-3">
              <h3 class="m-0 text-lg font-semibold">{{ entry.name }}</h3>
              @if (entry.tag) {
                <span [attr.data-tag]="entry.tag" class="text-sm text-et-surface-text-muted">{{ entry.tag }}</span>
              }
              @if (entry.reason) {
                <span class="text-sm text-et-surface-text-muted">Grund: {{ entry.reason }}</span>
              }
            </div>
            <div class="flex flex-wrap items-center gap-2 text-sm text-et-surface-text-muted">
              <span>Verwendet auf:</span>
              @for (page of entry.pages; track page.name) {
                <span>{{ page.name }} ({{ page.total }})</span>
                @for (use of page.sections; track use.sectionId) {
                  <button
                    [attr.data-usage]="use.sectionId"
                    (click)="
                      jump.emit(
                        use.pageId === START_PAGE_ID ? SECTION_NODE_VALUE_OF(use.pageId, use.sectionId) : use.sectionId
                      )
                    "
                    class="pointer-events-auto"
                    et-button
                    type="button"
                    size="xs"
                    variant="outline"
                  >
                    {{ use.section }}{{ use.countLabel }}
                  </button>
                }
              }
            </div>
            <div class="grid grid-cols-[8rem_minmax(0,1fr)] gap-4">
              @for (appearance of entry.appearances; track appearance.id) {
                <span [class.pt-6]="labelsStates(entry, appearance)" class="text-sm"
                  >{{ appearance.label }}{{ appearance.proposed ? ' (Vorschlag)' : '' }}</span
                >
                <div [style.grid-template-columns]="cellColumns(entry)" class="grid gap-4">
                  @for (state of states(entry); track state) {
                    <div class="flex min-w-0 flex-col gap-2">
                      @if (labelsStates(entry, appearance)) {
                        <span class="self-start text-xs text-et-surface-text-muted">{{ label(state) }}</span>
                      }
                      @if (liveSizes()?.[liveKeyOf(entry, { appearance, state })]; as size) {
                        <div
                          #live
                          [attr.data-live-cell]="liveKeyOf(entry, { appearance, state })"
                          [style.width.px]="size.width"
                          [style.height.px]="size.height"
                        ></div>
                      } @else {
                        <div
                          #cell
                          [attr.data-cell-part]="entry.id"
                          [attr.data-cell]="appearance.id + ':' + state"
                          [style]="themeStyle()"
                          class="et-color--inherited et-surface--direction flex items-start rounded-md bg-et-surface-background p-3 text-et-surface-text"
                        >
                          @if (previews().get(entry.id + ':' + appearance.id); as preview) {
                            <et-free-section
                              [nodes]="preview.nodes"
                              [css]="preview.css"
                              [sectionScope]="preview.scope"
                              [parts]="preview.parts"
                              [icons]="icons()"
                              [brand]="brand()"
                              [headingFont]="headingFont()"
                              [headingWeight]="headingWeight()"
                              [disabled]="state === 'disabled'"
                              class="w-full"
                            />
                          } @else if (entry.kind === 'button') {
                            <button
                              [variant]="value(appearance, 'variant')"
                              [size]="value(appearance, 'size')"
                              [disabled]="state === 'disabled'"
                              et-button
                              type="button"
                            >
                              Beispiel
                            </button>
                          } @else {
                            <et-card [variant]="value(appearance, 'variant')" class="w-full">
                              <span
                                [style.font-family]="headingFont()"
                                [style.font-weight]="headingWeight()"
                                class="text-lg font-semibold"
                                >Titel</span
                              >
                              <span class="text-sm text-et-surface-text-muted">Beispieltext</span>
                            </et-card>
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          </section>
        } @empty {
          <span class="text-sm text-et-surface-text-muted">Keine Seite verwendet bisher ein Teil.</span>
        }
      }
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
                [style.aspect-ratio]="ASPECT_RATIO_OF(image.aspect)"
                [style]="imageUrls()[image.id] ? null : PLACEHOLDER_STYLE_OF(image.id)"
                class="flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-md"
              >
                @if (imageUrls()[image.id]; as url) {
                  <img
                    [src]="url"
                    [alt]="image.label"
                    [class.object-contain]="image.fit === 'contain'"
                    [class.object-cover]="image.fit !== 'contain'"
                    class="size-full"
                  />
                }
              </div>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="flex flex-wrap items-baseline gap-2">
                  <span class="font-semibold">{{ image.label || image.id }}</span>
                  <span class="text-sm text-et-surface-text-muted">{{ image.purpose }} {{ image.aspect }}</span>
                  <span [class.font-semibold]="!image.file" class="text-sm" data-image-badge>{{
                    image.file ? 'Echtes Bild' : 'Platzhalter'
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
                accept="image/png,image/jpeg,image/webp,image/gif"
              />
              <button (click)="fileInput.click()" et-button type="button" size="sm" variant="outline">
                {{ image.file ? 'Bild ersetzen' : 'Echtes Bild wählen' }}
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
          @for (set of dataSets(); track set.id) {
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
              <div class="flex flex-wrap items-center gap-2 text-sm text-et-surface-text-muted">
                <span>Verwendet auf:</span>
                @for (use of set.uses; track use.pageId + use.sectionId) {
                  <button
                    [attr.data-data-usage]="use.sectionId"
                    (click)="
                      jump.emit(
                        use.section ? SECTION_NODE_VALUE_OF(use.pageId, use.sectionId) : PAGE_NODE_VALUE_OF(use.pageId)
                      )
                    "
                    et-button
                    type="button"
                    size="xs"
                    variant="outline"
                  >
                    {{ USE_LABEL_OF(use) }}
                  </button>
                } @empty {
                  <span>noch nirgends</span>
                }
              </div>
              <table class="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    @for (field of fieldsOf(set); track field.key) {
                      <th class="px-1 py-1 text-left font-normal text-et-surface-text-muted">{{ field.label }}</th>
                    }
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of set.rows; track $index; let rowIndex = $index) {
                    <tr [attr.data-data-row]="rowIndex">
                      @for (field of fieldsOf(set); track field.key) {
                        <td class="px-1 py-0.5">
                          <et-form-field size="sm">
                            <et-input
                              [value]="row[field.key] ?? ''"
                              [aria-label]="field.label + ', Zeile ' + (rowIndex + 1)"
                              [attr.data-data-cell]="rowIndex + ':' + field.key"
                              (valueChange)="cellEdited({ rowIndex, key: field.key, value: $event })"
                              (focusout)="cellCommitted(set, { rowIndex, key: field.key })"
                            />
                          </et-form-field>
                        </td>
                      }
                      <td class="w-0 px-1 py-0.5">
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
  imports: [BUTTON_IMPORTS, CardComponent, FORM_FIELD_IMPORTS, FreeSectionComponent, INPUT_IMPORTS],
  host: {
    class: 'block min-h-0 flex-1 text-et-surface-text',
    '[class.overflow-auto]': '!liveSizes()',
    '[class.bg-et-surface-background]': '!liveSizes()',
  },
})
export class PartBoardComponent {
  private bridge = injectStudioBridge();
  private renderer = injectRenderer();

  public entries = input.required<readonly BoardEntry[]>();
  public view = input<BoardView>('teile');
  public selected = input<string | null>(null);

  public themeStyle = input<Record<string, string>>({});
  public headingFont = input<string | null>(null);
  public headingWeight = input<number | null>(null);
  public parts = input<readonly PartRecord[]>([]);
  public icons = input<SiteIcons | null>(null);
  public brand = input('');
  public images = input<readonly ProductImage[]>([]);
  public imageUrls = input<Readonly<Record<string, string>>>({});
  public dataSets = input<readonly ProductDataSet[]>([]);
  public principles = input<readonly string[]>([]);
  /** Set while the board lies over the canvas: the size of each cell the canvas draws, by `<part>:<appearance>:<state>`. */
  public liveSizes = input<Readonly<Record<string, PartSize>> | null>(null);
  public places = output<BoardPlaces>();
  public jump = output<string>();
  public principleRemove = output<string>();
  public swap = output<ImageSwap>();
  public rows = output<DataRowsEdit>();
  private cells = viewChildren('cell', { read: ElementRef<HTMLElement> });
  private liveCells = viewChildren('live', { read: ElementRef<HTMLElement> });
  private root = viewChild.required<ElementRef<HTMLElement>>('root');
  private items = viewChildren('item', { read: ElementRef<HTMLElement> });
  private rootSize = signalElementDimensions(this.root);

  protected readonly ASPECT_RATIO_OF = aspectRatioOf;
  protected readonly PLACEHOLDER_STYLE_OF = placeholderStyleOf;
  protected readonly ROW_COUNT_LABEL_OF = rowCountLabelOf;
  protected readonly USE_LABEL_OF = useLabelOf;
  protected readonly PAGE_NODE_VALUE_OF = pageNodeValueOf;
  protected readonly SECTION_NODE_VALUE_OF = sectionNodeValueOf;
  protected readonly START_PAGE_ID = START_PAGE_ID;
  protected readonly PRINCIPLE_ID_OF = principleIdOf;
  private dataRows = computed(() => Object.fromEntries(this.dataSets().map((set) => [set.id, set.rows])));
  protected previews = computed(() => {
    const previews = new Map<string, CellPreview>();
    for (const entry of this.entries()) {
      const preview = entry.preview;
      if (!preview) continue;
      try {
        const node = firstPartOf(withDataRowsOf(freeTreeOf(preview.html), this.dataRows()), entry.id);
        if (!node) continue;
        const scope = `board-${entry.id}`;
        const css = scopedCssOf(preview.css, {
          scope: `[data-studio-section=${JSON.stringify(scope)}]`,
          heading: { font: this.headingFont(), weight: this.headingWeight() },
        });
        for (const appearance of entry.appearances) {
          const parts = this.parts().map((part) =>
            part.id === entry.id ? { ...part, appearance: appearance.appearance } : part,
          );
          previews.set(`${entry.id}:${appearance.id}`, { nodes: [node], css, scope, parts });
        }
      } catch {
        continue;
      }
    }

    return previews;
  });

  private cellWidths = signal<Readonly<Record<string, number>>>({});

  private draft: { rowIndex: number; key: string; value: string } | null = null;

  constructor() {
    afterRenderEffect(() => {
      const id = this.selected();
      this.view();
      const items = this.items();
      if (id && !this.liveSizes())
        items
          .find(({ nativeElement }) => nativeElement.ariaCurrent === 'true')
          ?.nativeElement.scrollIntoView({ block: 'start' });
    });
    afterRenderEffect(() => {
      this.entries();
      if (this.cells().length) this.bridge.forceBoardStates();
    });
    afterRenderEffect(() => {
      this.previews();
      this.themeStyle();
      this.icons();
      this.cellWidths.set(this.measuredCellWidths(this.cells()));
    });
    afterRenderEffect({
      read: () => {
        if (!this.liveSizes()) return;
        this.entries();
        this.cellWidths();
        this.rootSize();
        this.places.emit(this.placesOf(this.selected()));
      },
    });
    inject(DestroyRef).onDestroy(() => this.bridge.releaseBoardStates());
  }

  protected picked(id: string, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) this.swap.emit({ id, file });
  }

  protected fieldsOf(set: ProductDataSet) {
    return Object.entries(set.fields).map(([key, label]) => ({ key, label }));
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

  protected states(entry: BoardEntry) {
    return statesOf(entry.kind);
  }

  protected label(state: BoardState) {
    return STATE_LABELS[state];
  }

  protected cellColumns(entry: BoardEntry) {
    const states = statesOf(entry.kind);
    const live = entry.appearances.flatMap((appearance) =>
      states.map((state) => this.liveSizes()?.[this.liveKeyOf(entry, { appearance, state })]?.width ?? 0),
    );
    const width = Math.max(...live);

    return width ? liveColumnsOf(states.length, width) : cellColumnsOf(this.cellWidths()[entry.id] ?? 0);
  }

  protected liveKeyOf(entry: BoardEntry, { appearance, state }: { appearance: BoardAppearance; state: BoardState }) {
    return `${entry.id}:${appearance.id}:${state}`;
  }

  /** On the canvas the columns of a part line up, so only its first row names the states. */
  protected labelsStates(entry: BoardEntry, appearance: BoardAppearance) {
    return (
      !this.liveSizes()?.[this.liveKeyOf(entry, { appearance, state: 'default' })] ||
      appearance === entry.appearances[0]
    );
  }

  protected value(appearance: BoardAppearance, key: string) {
    return appearance.appearance[key] as never;
  }

  private placesOf(selected: string | null): BoardPlaces {
    const root = this.root().nativeElement;
    const box = root.getBoundingClientRect();
    const scale = box.width / root.offsetWidth || 1;
    const placeOf = (element: HTMLElement) => {
      const { left, top } = element.getBoundingClientRect();

      return { x: Math.round((left - box.left) / scale), y: Math.round((top - box.top) / scale) };
    };
    const item = this.items().find(({ nativeElement }) => nativeElement.dataset['boardPart'] === selected);

    return {
      cells: Object.fromEntries(
        this.liveCells().map(({ nativeElement }) => [nativeElement.dataset['liveCell'] ?? '', placeOf(nativeElement)]),
      ),
      width: root.offsetWidth,
      height: root.offsetHeight,
      top: item && selected ? placeOf(item.nativeElement).y : 0,
    };
  }

  private measuredCellWidths(cells: readonly ElementRef<HTMLElement>[]) {
    const widths: Record<string, number> = {};
    for (const { nativeElement: cell } of cells) {
      const part = cell.dataset['cellPart'] ?? '';
      const width = naturalCellWidthOf(cell, (element, style) => this.renderer.setStyle(element, style));
      widths[part] = Math.max(widths[part] ?? 0, width);
    }

    return widths;
  }
}
