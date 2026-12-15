import { Component, computed, input, resource, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent } from '../direction-cell.component';
import { DirectionSwitches, SwitchValues } from '../direction-switches';
import { DirectionSummary } from '../sketch.types';
import { shownUserPairsOf } from './user-change-fold.mjs';
import { loadUserStartValues } from './user-start-values';

export type UserChangePair = {
  part: string;
  widths?: (number | null)[];
  before: DirectionSummary | null;
  after: DirectionSummary;
  ownPart?: boolean;
  crop?: boolean;
};

type ShownSwitches = { switches: DirectionSwitches; values: SwitchValues };

const NO_PICKS: SwitchValues = {};

/**
 * One row per merged user or changed part: as merged on the left, changed on the right, each at every container width
 * of that user, cropped to the part when `crop` is set. A changed part shares one switch row between both sides, and a width without room for both stacks.
 */
@Component({
  selector: 'et-user-change-pairs',
  template: `
    @if (unchanged().length) {
      <p class="m-0 mb-space-4 text-ui-sm text-et-surface-text-muted" data-unchanged-users>
        unverändert: {{ unchanged().join(', ') }}
      </p>
    }
    @for (problem of drawnProblems(); track problem) {
      <p class="m-0 mb-space-4 w-fit text-ui-xs text-et-tone-fill" role="status" data-direction-drawn-problem>
        Zeichenfehler: {{ problem }}
      </p>
    }
    <div class="flex flex-col items-start gap-space-4">
      @for (pair of shownPairs(); track pair.part) {
        @if (pair.ownPart) {
          <div [attr.data-user-pair]="pair.part" class="flex max-w-[100cqw] flex-col items-start gap-space-3">
            <h3 class="m-0 text-ui-sm text-et-surface-text">{{ pair.part }}</h3>
            @if (pair.after.description || pair.after.cost) {
              <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
                @if (pair.after.description; as description) {
                  <p class="m-0" data-direction-description>{{ description }}</p>
                }
                @if (pair.after.cost; as cost) {
                  <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
                }
              </div>
            }
            @if (switchEntriesOf(pair.part); as entries) {
              @if (entries.length) {
                <div class="flex flex-col gap-space-1" data-switches>
                  @for (toggle of entries; track toggle.key) {
                    <div
                      [attr.aria-label]="toggle.key"
                      [attr.data-switch]="toggle.key"
                      class="flex flex-wrap items-center gap-space-1"
                      role="group"
                    >
                      <span class="min-w-16 text-ui-xs text-et-surface-text-muted">{{ toggle.key }}</span>
                      @for (value of toggle.values; track $index) {
                        <button
                          [pressed]="toggle.value === value"
                          (click)="pick({ part: pair.part, key: toggle.key, value })"
                          et-button
                          type="button"
                          size="sm"
                          variant="outline"
                          color="surface"
                          pressedColor="brand"
                        >
                          {{ value }}
                        </button>
                      }
                    </div>
                  }
                </div>
              }
            }
            @for (width of widthsOf(pair); track $index) {
              <div class="flex items-start gap-space-4" data-pair-row>
                @if (pair.before; as before) {
                  <et-direction-cell
                    [direction]="before"
                    [sketchKey]="product() + ':' + pair.part"
                    [frameWidth]="width"
                    [label]="labelOf('vorher', width)"
                    [sharedValues]="picksOf(pair.part)"
                    [attr.data-pair-width]="width"
                    [rowShare]="2"
                    (switchesShown)="show(pair.part, { before: $event })"
                    fitToRow
                    data-pair-before
                  />
                }
                <et-direction-cell
                  [direction]="bare(pair.after)"
                  [sketchKey]="sketchKey()"
                  [frameWidth]="width"
                  [label]="labelOf('nachher', width)"
                  [sharedValues]="picksOf(pair.part)"
                  [attr.data-pair-width]="width"
                  [rowShare]="pair.before ? 2 : 1"
                  (switchesShown)="show(pair.part, { after: $event })"
                  fitToRow
                  data-pair-after
                />
              </div>
            }
          </div>
        } @else {
          <div [attr.data-user-pair]="pair.part" class="flex max-w-[100cqw] flex-col items-start gap-space-2">
            <h3 class="m-0 text-ui-sm text-et-surface-text">{{ pair.part }}</h3>
            @if (starts.hasValue()) {
              <div class="flex max-w-full flex-wrap items-start gap-space-4">
                <div class="flex items-start gap-space-2" data-pair-before>
                  @if (pair.before; as before) {
                    @for (width of widthsOf(pair); track $index) {
                      <et-direction-cell
                        [direction]="before"
                        [sketchKey]="product() + ':' + pair.part"
                        [frameWidth]="width"
                        [label]="labelOf('vorher', width)"
                        [crop]="!!pair.crop"
                        [fixedValues]="startOf(pair)"
                        [markOwnPart]="!foundation()"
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
                      [crop]="!!pair.crop"
                      [fixedValues]="startOf(pair)"
                      [markOwnPart]="!foundation()"
                      [attr.data-pair-width]="width"
                    />
                  }
                </div>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, DirectionCellComponent],
})
export class UserChangePairsComponent {
  public pairs = input.required<UserChangePair[]>();
  public product = input.required<string>();
  public sketchKey = input.required<string>();
  public foundation = input(false);
  /** Users whose crops look the same before and after; they show in one line instead of as pairs. */
  public unchanged = input<string[]>([]);

  private shown = signal<Record<string, { before?: ShownSwitches; after?: ShownSwitches }>>({});
  private picks = signal<Record<string, SwitchValues>>({});

  private userEntries = computed(
    () => [
      ...new Set(this.pairs().flatMap(({ ownPart, after }) => (!ownPart && after.host ? [after.host.entry] : []))),
    ],
    { equal: (a, b) => a.length === b.length && a.every((entry, index) => entry === b[index]) },
  );

  protected starts = resource({
    params: () => this.userEntries(),
    loader: ({ params }) =>
      Promise.all(params.map(loadUserStartValues)).then((values) =>
        Object.fromEntries(params.map((entry, index) => [entry, values[index] ?? {}])),
      ),
  });

  protected drawnProblems = computed(() => this.pairs()[0]?.after.drawnProblems ?? []);
  protected shownPairs = computed(() => shownUserPairsOf(this.pairs(), this.unchanged()));

  protected startOf(pair: UserChangePair) {
    return this.starts.value()?.[pair.after.host?.entry ?? ''] ?? null;
  }

  protected widthsOf(pair: UserChangePair) {
    return pair.widths?.length ? pair.widths : [null];
  }

  protected labelOf(label: string, width: number | null) {
    return width === null ? label : `${label} · ${width}px`;
  }

  protected bare(direction: DirectionSummary): DirectionSummary {
    return { ...direction, description: null, cost: null, drawnProblems: [] };
  }

  protected picksOf(part: string) {
    return this.picks()[part] ?? NO_PICKS;
  }

  protected switchEntriesOf(part: string) {
    const { before, after } = this.shown()[part] ?? {};
    const picked = this.picksOf(part);
    const keys = [...new Set([...Object.keys(before?.switches ?? {}), ...Object.keys(after?.switches ?? {})])];

    return keys.map((key) => {
      const values = [...new Set([...(before?.switches[key] ?? []), ...(after?.switches[key] ?? [])])];
      const value =
        key in picked ? picked[key] : key in (before?.values ?? {}) ? before?.values[key] : after?.values[key];

      return { key, values, value };
    });
  }

  protected show(part: string, side: { before?: ShownSwitches; after?: ShownSwitches }) {
    this.shown.update((all) => ({ ...all, [part]: { ...all[part], ...side } }));
  }

  protected pick({ part, key, value }: { part: string; key: string; value: unknown }) {
    this.picks.update((all) => ({ ...all, [part]: { ...all[part], [key]: value } }));
  }
}
