import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { BOARD_STATES, BOARD_VARIANTS, kindLabel, nodeById } from './frames.data';
import { PreviewBoxComponent } from './preview-box.component';

@Component({
  selector: 'et-node-view',
  template: `
    <div class="flex items-center gap-2">
      <span class="text-sm text-et-surface-text-muted">{{ kind() }} /</span>
      <span class="text-lg font-semibold">{{ node().name }}</span>
    </div>
    @switch (node().kind) {
      @case ('seite') {
        <div class="grid min-h-0 flex-1 grid-cols-[1fr_auto] gap-6">
          <div class="flex min-h-0 flex-col gap-2">
            <span class="text-xs text-et-surface-text-muted">Desktop</span>
            <et-preview-box [label]="node().name" class="flex-1" device="desktop" />
          </div>
          <div class="flex min-h-0 w-64 flex-col gap-2">
            <span class="text-xs text-et-surface-text-muted">Handy</span>
            <et-preview-box [label]="node().name" class="flex-1" device="phone" />
          </div>
        </div>
      }
      @case ('baustein') {
        <div
          class="grid min-h-0 flex-1 grid-cols-[auto_repeat(4,1fr)] grid-rows-[auto_repeat(3,1fr)] items-stretch gap-3"
        >
          <span></span>
          @for (state of STATES; track state) {
            <span class="text-xs text-et-surface-text-muted">{{ state }}</span>
          }
          @for (variant of VARIANTS; track variant) {
            <span class="flex items-center pr-3 text-xs text-et-surface-text-muted">{{ variant }}</span>
            @for (state of STATES; track state) {
              <div
                class="flex items-center justify-center rounded-lg border border-et-surface-border bg-et-surface-background"
              >
                <span class="h-6 w-1/2 rounded-sm bg-et-surface-next-background"></span>
              </div>
            }
          }
        </div>
      }
      @default {
        <div class="grid min-h-0 flex-1 grid-cols-3 content-start gap-4">
          @for (token of TOKENS; track token) {
            <div class="flex flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background p-3">
              <span class="h-16 rounded-md bg-et-surface-next-background"></span>
              <span class="text-sm">{{ node().name }} {{ token }}</span>
            </div>
          }
        </div>
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [PreviewBoxComponent],
  host: { class: 'flex h-full min-h-0 flex-col gap-4' },
})
export class NodeViewComponent {
  public nodeId = input.required<string>();

  protected readonly STATES = BOARD_STATES;
  protected readonly VARIANTS = BOARD_VARIANTS;
  protected readonly TOKENS = [1, 2, 3, 4, 5, 6];

  protected node = computed(() => nodeById(this.nodeId()));
  protected kind = computed(() => kindLabel(this.node().kind));
}
