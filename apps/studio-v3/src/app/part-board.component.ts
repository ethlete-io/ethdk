import { afterRenderEffect, Component, DestroyRef, inject, input, output, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, CardComponent } from '@ethlete/components';
import { injectStudioBridge } from './studio-bridge';
import { BoardAppearance, BoardEntry, BoardState, statesOf } from './explorer-tree';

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
                  @if (entry.kind === 'button') {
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
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, CardComponent],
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
  public jump = output<string>();

  constructor() {
    afterRenderEffect(() => {
      this.entries();
      this.bridge.forceBoardStates();
    });
    inject(DestroyRef).onDestroy(() => this.bridge.releaseBoardStates());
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
