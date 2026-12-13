import { PlatformLocation } from '@angular/common';
import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent } from './direction-cell.component';
import { PartCasesReply, PartTheme, RebuildTarget, RebuildVerdict } from './part-cases.types';
import { DirectionSummary } from './sketch.types';
import { pairsOfQuery } from './rebuild-pair-filter.mjs';
import { valueTextOf } from './scope-rows.mjs';
import { revealedCount } from './revealed-count';

const VERDICT_LABELS: Record<RebuildVerdict, string> = {
  unchanged: 'unverändert',
  changed: 'geändert',
  unknown: 'unbekannt',
};

const PAIRS_PER_STEP = 6;

/** Shows one before/after pair per old case of the published rebuild of a matrix part, with its verdict. */
@Component({
  selector: 'et-rebuild-pairs',
  template: `
    @if (matrix().rebuild; as rebuild) {
      <section
        [attr.data-revision]="rebuild.revision"
        class="mb-space-5 flex flex-col gap-space-3"
        aria-label="Neuaufbau"
        data-rebuild-pairs
      >
        <h2 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Neuaufbau · Revision {{ rebuild.revision }}</h2>
        <p class="m-0 text-ui-sm text-et-surface-text-muted" data-rebuild-count>{{ summary() }}</p>
        @for (pair of shownPairs(); track pair.id) {
          <div
            [attr.data-rebuild-case]="pair.id"
            [attr.data-verdict]="pair.verdict"
            class="flex flex-wrap items-start gap-space-4"
          >
            <div class="flex min-w-16 flex-col gap-space-1">
              <span class="font-ui-medium text-ui-sm text-et-surface-text">{{ pair.id }}</span>
              <span class="text-ui-sm text-et-surface-text" data-verdict-label>{{ pair.verdictLabel }}</span>
              @if (pair.reason) {
                <span class="text-ui-xs text-et-surface-text-muted">{{ pair.reason }}</span>
              }
              @for (problem of pair.problems; track $index) {
                <span class="text-ui-xs text-et-surface-text" data-rebuild-problem>{{ problem }}</span>
              }
            </div>
            @for (side of pair.sides; track side.key) {
              <div
                [attr.data-rebuild-side]="side.key"
                class="flex flex-col gap-space-1 bg-et-surface-background p-space-2"
              >
                @if (side.view; as view) {
                  <et-direction-cell
                    [label]="side.label"
                    [direction]="view.direction"
                    [drawing]="view.drawing"
                    [fixedValues]="view.target.inputs"
                    [fixedTheme]="view.target.theme"
                    [fixedInteraction]="view.target.interaction"
                    [sketchKey]="cellKey()"
                  />
                  <span class="text-ui-xs text-et-surface-text-muted" data-rebuild-theme>{{ view.theme }}</span>
                  <span class="text-ui-xs text-et-surface-text-muted" data-rebuild-inputs>{{ view.inputs }}</span>
                } @else {
                  <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ side.label }}: keine Zuordnung</p>
                }
              </div>
            }
          </div>
        }
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent],
  host: { class: 'block' },
})
export class RebuildPairsComponent {
  private location = inject(PlatformLocation);
  public matrix = input.required<PartCasesReply>();
  public direction = input.required<DirectionSummary>();

  private search = this.location.search;
  protected cellKey = computed(() => `${this.matrix().product}:${this.matrix().part.replaceAll('/', ':')}:rebuild`);
  private pairs = computed(() => {
    const { rebuild, drawings, themeEntries } = this.matrix();
    const direction = this.direction();
    if (!rebuild) return [];

    return pairsOfQuery(rebuild.pairs, this.search).map((pair) => {
      const drawing = drawings?.[pair.id] ?? null;
      const before = {
        ...direction,
        key: pair.id,
        entry: drawing ? null : direction.entry,
        themes: themeEntries,
      };
      const after = {
        ...direction,
        key: pair.id,
        entry: rebuild.after,
        revision: rebuild.revision,
        themes: themeEntries,
      };
      const viewOf = (target: RebuildTarget | null, side: { direction: DirectionSummary; drawing: typeof drawing }) =>
        target && {
          ...side,
          target,
          theme: themeTextOf(target.theme),
          inputs: inputsTextOf(target),
        };

      return {
        ...pair,
        verdictLabel: VERDICT_LABELS[pair.verdict],
        sides: [
          { key: 'before', label: 'vorher', view: viewOf(pair.before, { direction: before, drawing }) },
          { key: 'after', label: 'nachher', view: viewOf(pair.after, { direction: after, drawing: null }) },
        ],
      };
    });
  });
  private shownCount = revealedCount({ total: () => this.pairs().length, step: PAIRS_PER_STEP, start: 0 });
  protected shownPairs = computed(() => this.pairs().slice(0, this.shownCount()));
  protected summary = computed(() => {
    const pairs = this.matrix().rebuild?.pairs ?? [];
    const count = (verdict: RebuildVerdict) => pairs.filter((pair) => pair.verdict === verdict).length;

    return `${pairs.length} Fälle: ${count('unchanged')} unverändert, ${count('changed')} geändert, ${count('unknown')} unbekannt`;
  });
}

const themeTextOf = ({ surface, color }: PartTheme) =>
  `Oberfläche ${surface ?? 'Standard'} · Akzent ${color ?? 'Standard'}`;

const inputsTextOf = ({ inputs, interaction }: RebuildTarget) =>
  [...Object.entries(inputs).map(([key, value]) => `${key}: ${valueTextOf(value)}`), `Zustand: ${interaction}`].join(
    ', ',
  );
