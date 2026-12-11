import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent, DirectionNote } from './direction-cell.component';
import { FreeWidthCellComponent } from './free-width-cell.component';
import { NoteBoxComponent } from './notes/note-box.component';
import { GridCellDirective, GridColumn, GridRowHeadDirective, RoundGridComponent } from './round-grid.component';
import { DirectionSummary, NoteSummary, SketchSummary } from './sketch.types';

export const ALONE_COLUMN: GridColumn = { key: 'allein', label: 'allein', width: null };
export const FREE_COLUMN: GridColumn = { key: 'frei', label: 'frei', width: null };

/** The direction rows of a round across `columns`; a cell of a column with a host renders inside that part. */
@Component({
  selector: 'et-direction-grid',
  template: `
    <et-round-grid [rows]="rows()" [columns]="headerColumns()">
      <ng-template let-row etGridRowHead>
        @let direction = directionOf(row.key);
        <div class="flex w-72 flex-col gap-space-2 p-space-3" data-grid-row-head>
          <div class="flex items-center gap-space-2">
            <h3
              class="m-0 rounded-full px-space-2 py-0.5 font-ui-medium text-ui-xs text-et-surface-text shadow-[0_0_0_1px_var(--et-surface-border)]"
            >
              <span class="block cap-trim">{{ row.label }}</span>
            </h3>
            @if (picked() === row.key) {
              <span class="text-ui-xs text-et-surface-text-muted" data-picked>gewählt</span>
            } @else if (pickable() && direction.entry) {
              <button
                (click)="choose.emit(row.key)"
                et-button
                type="button"
                size="sm"
                variant="outline"
                color="surface"
              >
                Auswählen
              </button>
            }
          </div>
          @if (direction.description; as description) {
            <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-description>{{ description }}</p>
          }
          @if (direction.cost; as cost) {
            <p class="m-0 text-ui-xs text-et-surface-text-muted" data-direction-cost>Aufwand: {{ cost }}</p>
          }
          @if (direction.entry) {
            <et-note-box
              [notes]="notesOf(row.key, null)"
              (save)="note.emit({ key: row.key, width: null, note: { text: $event, point: null } })"
              label="Notiz zur Richtung"
            />
          }
        </div>
      </ng-template>
      <ng-template let-row let-column="column" etGridCell>
        @let direction = directionOf(row.key);
        @if (column.key === ALONE_KEY) {
          <div class="flex flex-col gap-space-4">
            @for (width of aloneWidthsOf(row.key); track width) {
              <et-direction-cell
                [direction]="bare(direction)"
                [sketchKey]="sketchKey()"
                [discarded]="discarded()"
                [piece]="direction.piece ?? null"
                [frameWidth]="width"
                [attr.data-width]="'allein ' + width + 'px'"
                data-part-alone
                everyInstance
                label="allein"
                headless
              />
            }
          </div>
        } @else if (column.key === FREE_KEY) {
          @if (row.key === freeDirection()) {
            <et-free-width-cell [direction]="bare(direction)" [sketchKey]="sketchKey()" />
          }
        } @else if (column.host && isHidden(row.key, column.key)) {
          <et-direction-cell
            [direction]="bare(direction)"
            [sketchKey]="sketchKey()"
            [discarded]="discarded()"
            [picked]="picked() === row.key"
            [frameWidth]="column.width"
            [attr.data-width]="column.key"
            data-part-hidden
            headless
            fitToStage
          />
        } @else if (column.host) {
          <et-direction-cell
            [direction]="inHost(direction, column.host)"
            [sketchKey]="sketchKey()"
            [discarded]="discarded()"
            [label]="column.host"
            [picked]="picked() === row.key"
            [frameWidth]="column.width"
            [frameHeight]="column.height ?? null"
            [attr.data-width]="column.key"
            (slotWidth)="recordSlot({ row: row.key, column: column.key, width: $event })"
            (partHidden)="recordHidden({ row: row.key, column })"
            headless
            crop
          />
        } @else {
          <et-direction-cell
            [direction]="bare(direction)"
            [sketchKey]="sketchKey()"
            [discarded]="discarded()"
            [piece]="direction.piece ?? null"
            [everyInstance]="!!direction.piece"
            [frameWidth]="column.width"
            [frameHeight]="column.height ?? null"
            [picked]="picked() === row.key || widthPicks()[column.key] === row.key"
            [pickable]="widthPickable() && !column.check"
            [pickLabel]="column.width === null ? 'Auswählen' : 'Für ' + column.width + ' wählen'"
            [notes]="notesOf(row.key, column.key)"
            [noteLabel]="column.width === null ? 'Notiz zur Richtung' : 'Notiz zur Zelle'"
            [attr.data-width]="column.key"
            [notable]="!column.check"
            (note)="note.emit({ key: row.key, width: column.key, note: $event })"
            (choose)="chooseWidth.emit({ key: row.key, width: column.key })"
            headless
            fitToStage
          />
        }
      </ng-template>
    </et-round-grid>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    DirectionCellComponent,
    FreeWidthCellComponent,
    NoteBoxComponent,
    RoundGridComponent,
    GridRowHeadDirective,
    GridCellDirective,
  ],
})
export class DirectionGridComponent {
  public directions = input.required<DirectionSummary[]>();
  public columns = input.required<GridColumn[]>();
  public sketchKey = input.required<string>();
  public notes = input<NoteSummary[]>([]);
  public picked = input<string | null>(null);
  public pickable = input(false);
  /** The direction picked per width column; a cell is picked for its width alone. */
  public widthPicks = input<Record<string, string>>({});
  public widthPickable = input(false);
  /** The direction the frei column renders at a width the user drags; the other rows leave it empty. */
  public freeDirection = input<string | null>(null);
  /** The widths a part is drawn at alone when it has no page or container user to take its slot width from. */
  public productWidths = input<number[]>([]);
  public discarded = input<{ name: string }[]>([]);
  public choose = output<string>();
  public chooseWidth = output<{ key: string; width: string }>();
  public note = output<{ key: string; width: string | null; note: DirectionNote }>();

  protected readonly ALONE_KEY = ALONE_COLUMN.key;
  protected readonly FREE_KEY = FREE_COLUMN.key;
  protected rows = computed(() =>
    this.directions().map((direction) => ({ key: direction.key, label: `Richtung ${direction.key}` })),
  );

  private slots = signal<Record<string, Record<string, number>>>({});

  private hidden = signal<ReadonlySet<string>>(new Set());

  protected headerColumns = computed(() => {
    const hiddenColumns = new Set([...this.hidden()].map((key) => key.slice(key.indexOf(':') + 1)));

    return this.columns().map((column) =>
      hiddenColumns.has(column.key)
        ? {
            ...column,
            label: `${column.label} · gerade ausgeblendet`,
          }
        : column,
    );
  });

  protected aloneWidthsOf(row: string) {
    const users = this.columns().filter(({ key }) => key !== ALONE_COLUMN.key && key !== FREE_COLUMN.key);
    const measured = this.slots()[row] ?? {};
    const widths = users.map((column) => (column.host ? measured[column.key] : column.width));

    if (!users.length) return this.productWidths();
    if (widths.some((width) => width === undefined || width === null)) return [];

    return [...new Set(widths as number[])].sort((a, b) => a - b);
  }

  protected isHidden(row: string, column: string) {
    return this.hidden().has(`${row}:${column}`);
  }

  protected recordHidden({ row, column }: { row: string; column: GridColumn }) {
    this.hidden.update((hidden) => new Set([...hidden, `${row}:${column.key}`]));
    if (column.width !== null) this.recordSlot({ row, column: column.key, width: column.width });
  }

  protected recordSlot({ row, column, width }: { row: string; column: string; width: number }) {
    this.slots.update((slots) => ({ ...slots, [row]: { ...slots[row], [column]: width } }));
  }

  protected directionOf(key: string) {
    return this.directions().find((direction) => direction.key === key) as DirectionSummary;
  }

  protected notesOf(direction: string, width: string | null) {
    return this.notes().filter((note) => note.direction === direction && (note.width ?? null) === width);
  }

  protected bare(direction: DirectionSummary): DirectionSummary {
    return { ...direction, description: null, cost: null };
  }

  protected inHost(direction: DirectionSummary, part: string): DirectionSummary {
    const host = direction.users?.find((user) => user.part === part)?.host ?? null;

    return { ...direction, host, description: null, cost: null };
  }
}

export const widthColumnsOf = (widths: SketchSummary['widths']): GridColumn[] =>
  widths.map(({ name, width, height }) => ({ key: name, label: `${name} ${width} x ${height}`, width, height }));

const NARROWEST_WIDTH = 320;

export const narrowCheckColumnsOf = (widths: SketchSummary['widths']): GridColumn[] => {
  const narrowest = [...widths].sort((a, b) => a.width - b.width)[0];

  if (!narrowest || narrowest.width <= NARROWEST_WIDTH) return [];

  return [
    {
      key: `w${NARROWEST_WIDTH}`,
      label: `${NARROWEST_WIDTH} x ${narrowest.height} · schmalste Breite, nur Prüfung`,
      width: NARROWEST_WIDTH,
      height: narrowest.height,
      check: true,
    },
  ];
};

/**
 * One column per container width, users of equal width sharing it; a user without a known width gets its own column,
 * drawn at `pageWidthsOf(user)` when it is a page.
 */
export const containerColumnsOf = (
  users: NonNullable<DirectionSummary['users']>,
  {
    containers,
    pageWidthsOf,
  }: {
    containers: SketchSummary['containers'];
    pageWidthsOf: (part: string) => SketchSummary['widths'];
  },
): GridColumn[] => {
  const byWidth = new Map<number, string[]>();
  const unknown: string[] = [];

  for (const { part } of users) {
    const widths = containers.flatMap(({ user, width }) => (user === part && width !== null ? [width] : []));
    if (!widths.length) unknown.push(part);
    for (const width of new Set(widths)) byWidth.set(width, [...(byWidth.get(width) ?? []), part]);
  }

  return [
    ...[...byWidth]
      .sort(([a], [b]) => a - b)
      .map(([width, parts]) => ({ key: `${width}px`, label: `${parts.join(', ')} ${width} px`, width })),
    ...unknown.flatMap((part) => {
      const widths = pageWidthsOf(part);

      return widths.length
        ? widthColumnsOf(widths).map((column) => ({
            ...column,
            key: `${part} ${column.key}`,
            label: `${part} ${column.label}`,
            host: part,
          }))
        : [{ key: part, label: `${part} unbekannt`, width: null, host: part }];
    }),
  ];
};
