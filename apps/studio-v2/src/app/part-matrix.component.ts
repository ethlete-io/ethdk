import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { DirectionCellComponent, DirectionNote } from './direction-cell.component';
import { widthColumnsOf } from './direction-grid.component';
import { PartCasesReply, PartTheme, samePartTheme } from './part-cases.types';
import { RebuildPairsComponent } from './rebuild-pairs.component';
import { GridColumn } from './round-grid.component';
import { DirectionSummary } from './sketch.types';

const THEME_KINDS = [
  { key: 'surface', label: 'Oberfläche' },
  { key: 'color', label: 'Akzent' },
] as const;

type CellNote = DirectionNote & { caseId: string; theme: PartTheme };

@Component({
  selector: 'et-part-matrix',
  template: `
    <et-rebuild-pairs [matrix]="matrix()" [direction]="direction()" />
    <div class="mb-space-3 flex gap-space-3">
      @for (kind of THEME_KINDS; track kind.key) {
        @if (matrix().themes[kind.key].length) {
          <label class="flex items-center gap-space-2 text-ui-sm text-et-surface-text">
            {{ kind.label }}
            <select
              #theme
              (change)="changeTheme(kind.key, theme.value)"
              class="rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-1 text-et-surface-text"
            >
              <option [selected]="selection()[kind.key] === undefined" value="case">Wie in der Zelle</option>
              <option [selected]="selection()[kind.key] === ''" value="">Standard</option>
              @for (name of matrix().themes[kind.key]; track name) {
                <option [value]="name" [selected]="selection()[kind.key] === name">{{ name }}</option>
              }
            </select>
          </label>
        }
      }
    </div>
    <table [attr.aria-label]="matrix().part" class="border-separate border-spacing-2" data-part-matrix>
      <thead>
        <tr>
          <td></td>
          @for (column of columns(); track column.key) {
            <th class="text-left font-ui-medium text-ui-sm text-et-surface-text" scope="col">{{ column.label }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.label) {
          <tr>
            <th class="text-left align-top font-ui-medium text-ui-sm text-et-surface-text" scope="row">
              {{ row.label }}
            </th>
            @for (cell of row.cells; track cell.column.key) {
              <td class="align-top">
                @if (cell.preview; as preview) {
                  @for (view of [preview]; track view.key) {
                    <et-direction-cell
                      [attr.data-part-case]="view.caseId"
                      [direction]="view.direction"
                      [label]="view.label"
                      [drawing]="view.drawing"
                      [fixedValues]="view.inputs"
                      [fixedTheme]="view.theme"
                      [fixedInteraction]="view.interaction"
                      [frameWidth]="cell.column.width"
                      [frameHeight]="cell.column.height ?? null"
                      [sketchKey]="cellKey()"
                      [notes]="view.notes"
                      (note)="save.emit({ ...$event, caseId: view.caseId, theme: view.theme })"
                      noteLabel="Notiz zur Zelle"
                      notable
                    />
                  }
                }
              </td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent, RebuildPairsComponent],
  host: { class: 'mb-space-4 block' },
})
export class PartMatrixComponent {
  public matrix = input.required<PartCasesReply>();
  public direction = input.required<DirectionSummary>();
  public theme = input.required<Partial<PartTheme>>();

  public save = output<CellNote>();
  public themeChange = output<Partial<PartTheme>>();

  protected readonly THEME_KINDS = THEME_KINDS;
  protected cellKey = computed(() => `${this.matrix().product}:${this.matrix().part.replaceAll('/', ':')}`);
  protected columns = computed((): GridColumn[] => {
    const { cases, drawings, widths } = this.matrix();
    const widthColumns = widthColumnsOf(widths ?? []);
    if (!drawings && widthColumns.length) return widthColumns;

    return [...new Set(cases.map(({ column }) => column))].map(
      (key) => widthColumns.find((column) => column.key === key) ?? { key, label: key, width: null },
    );
  });
  protected selection = computed(() => {
    const selected = this.theme();
    const { themes } = this.matrix();

    return Object.fromEntries(
      THEME_KINDS.flatMap(({ key }) => {
        const name = selected[key];

        return name === null || (name && themes[key].includes(name)) ? [[key, name ?? '']] : [];
      }),
    );
  });
  protected rows = computed(() => {
    const { cases, drawings, notes, themeEntries } = this.matrix();
    const direction = this.direction();
    const selection = this.selection();
    const rows = new Map<string, Map<string, (typeof cases)[number]>>();
    for (const cell of cases) {
      const row = rows.get(cell.row) ?? new Map();
      row.set(cell.column, cell);
      rows.set(cell.row, row);
    }

    return [...rows].map(([label, row]) => ({
      label,
      cells: this.columns().map((column) => {
        const own = row.get(column.key);
        const cell = own ?? (!drawings && column.width !== null ? row.values().next().value : undefined);
        if (!cell) return { column, preview: null };

        const theme = {
          surface: selection['surface'] === '' ? null : (selection['surface'] ?? cell.theme.surface),
          color: selection['color'] === '' ? null : (selection['color'] ?? cell.theme.color),
        };
        const drawing = drawings?.[cell.id] ?? null;
        const preview = {
          key: JSON.stringify([cell.id, theme]),
          caseId: cell.id,
          label: own ? null : label,
          theme,
          inputs: cell.inputs,
          interaction: cell.interaction,
          drawing,
          direction: { ...direction, key: cell.id, entry: drawing ? null : direction.entry, themes: themeEntries },
          notes: notes
            .filter((entry) => entry.id === cell.id && samePartTheme(entry.theme, theme))
            .map(({ note }) => note),
        };

        return { column, preview };
      }),
    }));
  });

  protected changeTheme(key: keyof PartTheme, value: string) {
    this.themeChange.emit({ ...this.theme(), [key]: value === 'case' ? undefined : value || null });
  }
}
