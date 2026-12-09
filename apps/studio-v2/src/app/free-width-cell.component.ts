import { httpResource } from '@angular/common/http';
import { Component, computed, input, model, ViewEncapsulation } from '@angular/core';
import { SLIDER_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent } from './direction-cell.component';
import { FREE_WIDTH_FROM, FREE_WIDTH_TO, freeWidthMarksOf, freeWidthOf, layoutTicksUrlOf } from './free-width.mjs';
import { DirectionSummary } from './sketch.types';

/** A direction at a width the user drags between 320 and 1920 px; the slider marks each measured layout tick. */
@Component({
  selector: 'et-free-width-cell',
  template: `
    <div class="flex flex-col gap-space-2" data-free-width>
      <div class="flex items-center gap-space-3">
        <et-slider
          [value]="width()"
          [min]="FROM"
          [max]="TO"
          [marks]="marks()"
          (valueChange)="dragTo($event)"
          class="w-xl"
          aria-label="Breite frei"
          data-free-width-slider
        />
        <span class="font-ui-medium text-ui-xs text-et-surface-text tabular-nums" data-free-width-value
          >{{ width() }} px</span
        >
        @if (measured.isLoading()) {
          <span class="text-ui-xs text-et-surface-text-muted" data-free-width-measuring>Umbrüche werden gemessen</span>
        }
      </div>
      <div class="max-w-full overflow-x-auto">
        <et-direction-cell
          [direction]="direction()"
          [sketchKey]="sketchKey()"
          [frameWidth]="width()"
          [attr.data-width]="width()"
          label="frei"
          headless
        />
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SLIDER_IMPORTS, DirectionCellComponent],
})
export class FreeWidthCellComponent {
  public direction = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  public width = model(1024);

  protected readonly FROM = FREE_WIDTH_FROM;
  protected readonly TO = FREE_WIDTH_TO;
  private ticksUrl = computed(() => layoutTicksUrlOf(this.sketchKey(), this.direction().key));
  protected measured = httpResource<{ ticks: number[] } | null>(() => this.ticksUrl());
  protected marks = computed(() => freeWidthMarksOf(this.measured.value()?.ticks ?? []));

  protected dragTo(width: number) {
    this.width.set(freeWidthOf(width));
  }
}
