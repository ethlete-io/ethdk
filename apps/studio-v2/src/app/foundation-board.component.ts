import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, resource, ViewEncapsulation } from '@angular/core';
import { loadPartThemes } from './direction-themes';
import { AA_RATIO, BoardColorTheme, BoardSurfaceTheme, colourBoardOf, scaleBoardOf } from './foundation-board.mjs';
import { PartSummary } from './sketch.types';

const isFontVar = (name: string) => name.startsWith('--et-font-family');

/** The part's own `--et-spacing` and `--et-radius-*` values; fonts stay in its drawing, which shows the sizes too. */
export const ownBoardScaleOf = (part: PartSummary) =>
  Object.fromEntries(Object.entries(part.ownScale ?? {}).filter(([name]) => !isFontVar(name)));

/** True when a foundations part has tokens for a board: its own theme export or its own scale values. */
export const hasFoundationBoard = (part: PartSummary) =>
  part.part.startsWith('foundations/') && (!!ownThemeEntryOf(part) || !!Object.keys(ownBoardScaleOf(part)).length);

export const ownThemeEntryOf = (part: PartSummary) =>
  part.themes.find((entry) => entry.split('?')[0] === part.entry) ?? null;

@Component({
  selector: 'et-foundation-board',
  template: `
    <ng-template #pairRow let-pair>
      <div class="flex items-center gap-space-3" data-board-pair>
        <div
          [style.background-color]="pair.background"
          [style.color]="pair.text"
          class="flex h-12 w-56 items-center rounded-sm px-space-3 text-ui-md shadow-[0_0_0_1px_var(--et-surface-border)]"
        >
          {{ pair.label }}
        </div>
        <span class="w-28 shrink-0 text-ui-xs text-et-surface-text-muted tabular-nums" data-board-ratio>
          @if (pair.ratio === null) {
            keine Kontrastzahl
          } @else {
            {{ pair.ratio }} : 1{{ pair.ratio < AA_RATIO ? ' · unter AA' : '' }}
          }
        </span>
      </div>
    </ng-template>

    @if (colours(); as board) {
      @for (surface of board.surfaces; track surface.name) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-surface>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">{{ surface.name }}</h3>
          @for (pair of surface.pairs; track pair.label) {
            <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: pair }" />
          }
        </section>
      }
      @for (accent of board.accents; track accent.name) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-accent>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Akzent {{ accent.name }}</h3>
          <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: accent.fill }" />
          @for (pair of accent.asText; track pair.label) {
            <ng-container *ngTemplateOutlet="pairRow; context: { $implicit: pair }" />
          }
        </section>
      }
    }
    @if (scale(); as board) {
      @if (board.spacing; as spacing) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-spacing>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Abstand · {{ spacing.value }}</h3>
          @for (bar of spacing.bars; track $index) {
            <div class="flex items-center gap-space-3">
              <span class="w-8 text-ui-xs text-et-surface-text-muted tabular-nums">×{{ bar.factor }}</span>
              <div [style.width]="bar.length" class="h-2 shrink-0 rounded-full bg-et-surface-text-muted"></div>
              <span class="text-ui-xs text-et-surface-text-muted tabular-nums">{{ bar.px ?? bar.length }}</span>
            </div>
          }
        </section>
      }
      @if (board.radius.length) {
        <section class="flex shrink-0 flex-col gap-space-2" data-board-radius>
          <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Radius</h3>
          <div class="flex flex-wrap gap-space-4">
            @for (step of board.radius; track step.step) {
              <div class="flex flex-col items-center gap-space-1">
                <div
                  [style.border-radius]="step.value"
                  class="size-16 border border-et-surface-text-muted bg-et-surface-border"
                ></div>
                <span class="text-ui-xs text-et-surface-text-muted tabular-nums">
                  {{ step.step }} · {{ step.px ?? step.value }}
                </span>
              </div>
            }
          </div>
        </section>
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet],
  host: {
    class: 'mb-space-4 grid grid-cols-[repeat(3,max-content)] items-start gap-x-space-8 gap-y-space-6',
    'data-foundation-board': '',
  },
})
export class FoundationBoardComponent {
  private document = inject(DOCUMENT);

  public part = input.required<PartSummary>();
  protected readonly AA_RATIO = AA_RATIO;

  private themes = resource({
    params: () => {
      const entry = ownThemeEntryOf(this.part());

      return entry ? [entry] : undefined;
    },
    loader: ({ params }) => loadPartThemes(params),
  });

  protected colours = computed(() => {
    const themes = this.themes.hasValue() ? this.themes.value() : null;

    return themes
      ? colourBoardOf(themes as { surfaceThemes: BoardSurfaceTheme[]; colorThemes: BoardColorTheme[] })
      : null;
  });

  protected scale = computed(() => {
    const part = this.part();
    const own = ownBoardScaleOf(part);

    return Object.keys(own).length
      ? scaleBoardOf(
          own,
          Number.parseFloat(getComputedStyle(this.document.documentElement).fontSize) || 16,
          part.spacingFactors,
        )
      : null;
  });
}
