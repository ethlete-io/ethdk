import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from '../direction-cell.component';
import { DirectionSummary } from '../sketch.types';

export type UserChangePair = {
  part: string;
  widths?: (number | null)[];
  before: DirectionSummary | null;
  after: DirectionSummary;
};

/** One column per merged user: the user as merged above, the user with the changed part inside below, each at every container width of that user. */
@Component({
  selector: 'et-user-change-pairs',
  template: `
    <div [style.grid-template-columns]="columns()" class="grid grid-rows-[auto_auto_auto] items-start gap-space-2">
      @for (pair of pairs(); track pair.part) {
        <div [attr.data-user-pair]="pair.part" class="row-span-3 grid grid-rows-subgrid items-start">
          <h3 class="m-0 text-ui-sm text-et-surface-text">{{ pair.part }}</h3>
          <div class="flex items-start gap-space-2" data-pair-before>
            @if (pair.before; as before) {
              @for (width of widthsOf(pair); track $index) {
                <et-direction-cell
                  [direction]="before"
                  [sketchKey]="product() + ':' + pair.part"
                  [frameWidth]="width"
                  [label]="labelOf('vorher', width)"
                  [attr.data-pair-width]="width"
                />
              }
            }
          </div>
          <div class="flex items-start gap-space-2" data-pair-after>
            @for (width of widthsOf(pair); track $index) {
              <et-direction-cell
                [direction]="pair.after"
                [sketchKey]="sketchKey()"
                [frameWidth]="width"
                [label]="labelOf(pair.after.host ? 'nachher' : 'nachher · Teil', width)"
                [attr.data-pair-width]="width"
              />
            }
          </div>
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent],
})
export class UserChangePairsComponent {
  public pairs = input.required<UserChangePair[]>();
  public product = input.required<string>();
  public sketchKey = input.required<string>();

  protected columns = computed(() => `repeat(${Math.max(1, this.pairs().length)}, max-content)`);

  protected widthsOf(pair: UserChangePair) {
    return pair.widths?.length ? pair.widths : [null];
  }

  protected labelOf(label: string, width: number | null) {
    return width === null ? label : `${label} · ${width}px`;
  }
}
