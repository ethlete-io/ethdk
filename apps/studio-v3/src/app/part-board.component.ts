import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, CardComponent } from '@ethlete/components';
import { aspectRatioOf, FreeNode, firstPartOf, freeTreeOf, scopedCssOf } from './free-section';
import { FreeSectionComponent } from './free-section.component';
import { injectStudioBridge, PartRecord, ProductImage, SiteIcons } from './studio-bridge';
import { BoardAppearance, BoardEntry, BoardState, statesOf } from './explorer-tree';

export type ImageSwap = { id: string; file: File };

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
    <div class="flex flex-col gap-6 overflow-auto p-6" data-part-board>
      <h2 class="m-0 text-xl font-semibold">Teile</h2>
      @for (entry of entries(); track entry.id) {
        <section [attr.data-board-part]="entry.id" class="flex flex-col gap-3 border-b border-et-surface-border pb-6">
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
                  (click)="jump.emit(use.sectionId)"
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
          <div [style.grid-template-columns]="columns(entry)" class="grid gap-4">
            <span></span>
            @for (state of states(entry); track state) {
              <span class="text-xs text-et-surface-text-muted">{{ label(state) }}</span>
            }
            @for (appearance of entry.appearances; track appearance.id) {
              <span class="text-sm">{{ appearance.label }}{{ appearance.proposed ? ' (Vorschlag)' : '' }}</span>
              @for (state of states(entry); track state) {
                <div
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
            }
          </div>
        </section>
      } @empty {
        <span class="text-sm text-et-surface-text-muted">Keine Seite verwendet bisher ein Teil.</span>
      }
      <section class="flex flex-col gap-3" data-image-list>
        <h2 class="m-0 text-xl font-semibold">Bilder</h2>
        @for (image of images(); track image.id) {
          <div
            [attr.data-image-entry]="image.id"
            [attr.data-image-state]="image.file ? 'real' : 'placeholder'"
            class="flex items-center gap-4 border-b border-et-surface-border pb-3"
          >
            <div
              [style.aspect-ratio]="ASPECT_RATIO_OF(image.aspect)"
              class="flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed border-et-surface-border bg-et-surface-next-background"
            >
              @if (imageUrls()[image.id]; as url) {
                <img [src]="url" [alt]="image.label" class="size-full object-cover" />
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
                  <span>{{ use.pageName }} · {{ use.section }}{{ use.count > 1 ? ' (' + use.count + ')' : '' }}</span>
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
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, CardComponent, FreeSectionComponent],
  host: {
    class: 'block min-h-0 flex-1 overflow-auto bg-et-surface-background text-et-surface-text',
  },
})
export class PartBoardComponent {
  private bridge = injectStudioBridge();

  public entries = input.required<readonly BoardEntry[]>();
  public themeStyle = input<Record<string, string>>({});
  public headingFont = input<string | null>(null);
  public headingWeight = input<number | null>(null);
  public parts = input<readonly PartRecord[]>([]);
  public icons = input<SiteIcons | null>(null);
  public brand = input('');
  public images = input<readonly ProductImage[]>([]);
  public imageUrls = input<Readonly<Record<string, string>>>({});
  public jump = output<string>();
  public swap = output<ImageSwap>();

  protected readonly ASPECT_RATIO_OF = aspectRatioOf;
  protected previews = computed(() => {
    const previews = new Map<string, CellPreview>();
    for (const entry of this.entries()) {
      const preview = entry.preview;
      if (!preview) continue;
      try {
        const node = firstPartOf(freeTreeOf(preview.html), entry.id);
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

  constructor() {
    afterRenderEffect(() => {
      this.entries();
      this.bridge.forceBoardStates();
    });
    inject(DestroyRef).onDestroy(() => this.bridge.releaseBoardStates());
  }

  protected picked(id: string, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) this.swap.emit({ id, file });
  }

  protected states(entry: BoardEntry) {
    return statesOf(entry.kind);
  }

  protected label(state: BoardState) {
    return STATE_LABELS[state];
  }

  protected columns(entry: BoardEntry) {
    return `8rem repeat(${this.states(entry).length}, minmax(0, 1fr))`;
  }

  protected value(appearance: BoardAppearance, key: string) {
    return appearance.appearance[key] as never;
  }
}
