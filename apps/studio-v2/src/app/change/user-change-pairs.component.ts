import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from '../direction-cell.component';
import { DirectionSummary } from '../sketch.types';

export type UserChangePair = {
  part: string;
  width: number | null;
  before: DirectionSummary | null;
  after: DirectionSummary;
};

/** One column per merged user: the user as merged above, the user with the changed part inside below. */
@Component({
  selector: 'et-user-change-pairs',
  template: `
    <div [style.grid-template-columns]="columns()" class="grid grid-rows-[auto_auto_auto] items-start gap-space-2">
      @for (pair of pairs(); track pair.part) {
        <div [attr.data-user-pair]="pair.part" class="row-span-3 grid grid-rows-subgrid items-start">
          <h3 class="m-0 text-ui-sm text-et-surface-text">{{ pair.part }}</h3>
          <div data-pair-before>
            @if (pair.before; as before) {
              <et-direction-cell
                [direction]="before"
                [sketchKey]="product() + ':' + pair.part"
                [frameWidth]="pair.width"
                label="vorher"
              />
            }
          </div>
          <div data-pair-after>
            <et-direction-cell
              [direction]="pair.after"
              [sketchKey]="sketchKey()"
              [frameWidth]="pair.width"
              [label]="pair.after.host ? 'nachher' : 'nachher · Teil'"
            />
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
}
