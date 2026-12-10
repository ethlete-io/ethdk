import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent, DirectionNote } from './direction-cell.component';
import { elementCasesOf } from './element-cases.mjs';
import { PartCasesReply, PartTheme, samePartTheme } from './part-cases.types';
import { DirectionSummary } from './sketch.types';

const SHOWN_CASES = 6;

type CaseNote = DirectionNote & { caseId: string; theme: PartTheme };

@Component({
  selector: 'et-element-cells',
  template: `
    <div class="flex flex-wrap items-start gap-space-4" data-element-cells>
      @for (cell of shown(); track cell.key) {
        <ng-container *ngTemplateOutlet="caseCell; context: { $implicit: cell }" />
      } @empty {
        <et-direction-cell [direction]="direction()" [sketchKey]="cellKey()" [label]="label()" data-element-cell />
      }
    </div>
    @if (more().length) {
      <details class="mt-space-3 text-ui-sm text-et-surface-text-muted" data-more-cases>
        <summary>Weitere Fälle ({{ more().length }})</summary>
        <div class="flex flex-wrap items-start gap-space-4 pt-space-2">
          @for (cell of more(); track cell.key) {
            <ng-container *ngTemplateOutlet="caseCell; context: { $implicit: cell }" />
          }
        </div>
      </details>
    }
    <ng-template #caseCell let-cell>
      <et-direction-cell
        [attr.data-part-case]="cell.caseId"
        [direction]="cell.direction"
        [label]="cell.label"
        [drawing]="cell.drawing"
        [fixedValues]="cell.inputs"
        [fixedTheme]="cell.theme"
        [fixedInteraction]="cell.interaction"
        [sketchKey]="cellKey()"
        [notes]="cell.notes"
        (note)="save.emit({ ...$event, caseId: cell.caseId, theme: cell.theme })"
        noteLabel="Notiz zur Zelle"
        data-element-cell
        notable
      />
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent, NgTemplateOutlet],
  host: { class: 'mb-space-4 block' },
})
export class ElementCellsComponent {
  public cases = input.required<PartCasesReply | null>();
  public direction = input.required<DirectionSummary>();
  public label = input.required<string>();
  public cellKey = input.required<string>();

  public save = output<CaseNote>();

  private cells = computed(() => {
    const data = this.cases();
    if (!data) return [];

    const { cases, drawings, notes, themeEntries, widths } = data;
    const direction = this.direction();

    return elementCasesOf(cases, widths).map(({ cell, label }) => {
      const drawing = drawings?.[cell.id] ?? null;

      return {
        key: cell.id,
        caseId: cell.id,
        label,
        theme: cell.theme,
        inputs: cell.inputs,
        interaction: cell.interaction,
        drawing,
        direction: { ...direction, key: cell.id, entry: drawing ? null : direction.entry, themes: themeEntries },
        notes: notes
          .filter((entry) => entry.id === cell.id && samePartTheme(entry.theme, cell.theme))
          .map(({ note }) => note),
      };
    });
  });
  protected shown = computed(() => this.cells().slice(0, SHOWN_CASES));
  protected more = computed(() => this.cells().slice(SHOWN_CASES));
}
