import { Component, input, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from '../direction-cell.component';
import { DirectionSummary } from '../sketch.types';

export type UserChangePair = {
  part: string;
  widths?: (number | null)[];
  before: DirectionSummary | null;
  after: DirectionSummary;
  ownPart?: boolean;
};

/** One row per merged user or changed part: as merged on the left, changed on the right, each at every container width of that user. */
@Component({
  selector: 'et-user-change-pairs',
  template: `
    <div class="flex flex-col items-start gap-space-4">
      @for (pair of pairs(); track pair.part) {
        <div [attr.data-user-pair]="pair.part" class="flex flex-col items-start gap-space-2">
          <h3 class="m-0 text-ui-sm text-et-surface-text">{{ pair.part }}</h3>
          <div class="flex items-start gap-space-4">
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
                  [label]="labelOf(pair.ownPart || pair.after.host ? 'nachher' : 'nachher · Teil', width)"
                  [attr.data-pair-width]="width"
                />
              }
            </div>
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

  protected widthsOf(pair: UserChangePair) {
    return pair.widths?.length ? pair.widths : [null];
  }

  protected labelOf(label: string, width: number | null) {
    return width === null ? label : `${label} · ${width}px`;
  }
}
