import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { caseFrameGroupOf } from './case-frame-group';
import { interactionFoldOf, MATRIX_ROW_LIMIT } from './case-matrix.mjs';
import { DirectionCellComponent, DirectionNote } from './direction-cell.component';
import { widthColumnsOf } from './round-columns.mjs';
import { PartCasesReply, PartTheme, samePartTheme } from './part-cases.types';
import { RebuildPairsComponent } from './rebuild-pairs.component';
import { revealedCount } from './revealed-count';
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
    @if (fold(); as interactions) {
      <div
        class="mb-space-3 flex flex-wrap items-center gap-space-1"
        aria-label="interaction"
        data-matrix-state
        role="group"
      >
        <span class="min-w-16 text-ui-xs text-et-surface-text-muted">interaction</span>
        @for (value of interactions; track value) {
          <button
            [pressed]="interaction() === value"
            (click)="pickedInteraction.set(value)"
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
        @for (row of shownRows(); track row.label) {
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
                      [frameWidth]="cell.column.width ?? caseFrame.width()"
                      [frameHeight]="cell.column.height ?? null"
                      [fitToStage]="fold() !== null"
                      [headless]="fold() !== null"
                      [sketchKey]="cellKey()"
                      [notes]="view.notes"
                      [fluidMinWidth]="matrix().smallestWidth ?? null"
                      [leastWidth]="matrix().caseWidth ?? null"
                      [uncutMaxWidth]="matrix().largestWidth ?? null"
                      (note)="save.emit({ ...$event, caseId: view.caseId, theme: view.theme })"
                      (intrinsicWidth)="caseFrame.report(view.key, $event)"
                      reportsWidth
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
    @if (hiddenRows(); as hidden) {
      <button
        (click)="expanded.set(true)"
        et-button
        type="button"
        size="sm"
        variant="outline"
        color="surface"
        data-more-cases
      >
        Weitere Fälle ({{ hidden }})
      </button>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, DirectionCellComponent, RebuildPairsComponent],
  host: { class: 'mb-space-4 block' },
})
export class PartMatrixComponent {
  public matrix = input.required<PartCasesReply>();
  public direction = input.required<DirectionSummary>();
  public theme = input.required<Partial<PartTheme>>();
  /** The product widths, the columns of a folded matrix whose part names none of its own. */
  public productWidths = input<{ name: string; width: number; height: number }[]>([]);

  public save = output<CellNote>();
  public themeChange = output<Partial<PartTheme>>();

  protected readonly THEME_KINDS = THEME_KINDS;
  protected pickedInteraction = signal<string | null>(null);
  protected expanded = signal(false);
  private widthColumns = computed(() => widthColumnsOf(this.matrix().widths ?? []));
  protected fold = computed(() => {
    const { cases, drawings } = this.matrix();

    return !drawings && this.widthColumns().length ? null : interactionFoldOf(cases);
  });
  protected interaction = computed(() => {
    const values = this.fold();
    const picked = this.pickedInteraction();

    return values ? (picked && values.includes(picked) ? picked : values[0]) : null;
  });
  protected cellKey = computed(() => `${this.matrix().product}:${this.matrix().part.replaceAll('/', ':')}`);
  protected columns = computed((): GridColumn[] => {
    const { cases, drawings } = this.matrix();
    const widthColumns = this.widthColumns();
    if (!drawings && widthColumns.length) return widthColumns;
    if (this.fold()) {
      const product = widthColumnsOf(this.productWidths()).map((column) => ({ ...column, height: null }));

      return product.length && !drawings ? product : [{ key: '', label: '', width: null }];
    }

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
  public rows = computed(() => {
    const { cases, drawings, notes, themeEntries } = this.matrix();
    const direction = this.direction();
    const selection = this.selection();
    const interaction = this.interaction();
    const rows = new Map<string, Map<string, (typeof cases)[number]>>();
    for (const cell of cases) {
      const row = rows.get(cell.row) ?? new Map();
      if (interaction === null || cell.interaction === interaction)
        row.set(interaction === null ? cell.column : '', cell);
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

  private openRows = computed(() => (this.expanded() ? this.rows() : this.rows().slice(0, MATRIX_ROW_LIMIT)));
  private renderedRowCount = revealedCount({ total: () => this.openRows().length, step: 1 });
  protected shownRows = computed(() => this.openRows().slice(0, this.renderedRowCount()));
  private caseFrameKeys = computed(() =>
    this.rows()
      .slice(0, MATRIX_ROW_LIMIT)
      .flatMap(({ cells }) =>
        cells.flatMap(({ column, preview }) => (preview && column.width === null ? [preview.key] : [])),
      ),
  );
  protected caseFrame = caseFrameGroupOf({
    keys: this.caseFrameKeys,
    signature: () => JSON.stringify([this.caseFrameKeys(), this.interaction()]),
  });
  protected hiddenRows = computed(() => this.rows().length - this.openRows().length);

  protected changeTheme(key: keyof PartTheme, value: string) {
    this.themeChange.emit({ ...this.theme(), [key]: value === 'case' ? undefined : value || null });
  }
}
