import {
  booleanAttribute,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  resource,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, FORM_FIELD_IMPORTS, SELECT_IMPORTS } from '@ethlete/components';
import { axisPickAfter, axisSelectsOf } from './axis-pick.mjs';
import {
  axisChoicesOf,
  axisGridOf,
  AxisPick,
  AxisWidth,
  defaultAxesOf,
  partAxesOf,
  STATE_INPUT,
  THEME_AXIS,
  themeValuesOf,
  WIDTH_AXIS,
} from './axis-rows.mjs';
import { DirectionCellComponent } from './direction-cell.component';
import { SwitchValues } from './direction-switches';
import { loadDirection, productThemesOf } from './direction-themes';
import { GridCellDirective, GridRowHeadDirective, RoundGridComponent } from './round-grid.component';
import { scopeInteractionOf } from './scope-rows.mjs';
import { DirectionSummary, SketchScope } from './sketch.types';

/** A direction in a grid whose rows and columns are any input of the part or the theme, picked in two selects. */
@Component({
  selector: 'et-axis-grid',
  template: `
    <div class="flex flex-col gap-space-4" data-axis-grid>
      <div class="flex flex-wrap gap-space-3">
        @for (side of selects(); track side.key) {
          <div class="w-60">
            <et-form-field size="sm">
              <et-select
                [value]="pick()?.[side.key] ?? null"
                [aria-label]="side.label"
                [attr.data-axis-select]="side.key"
                (valueChange)="choose(side.key, $event)"
              >
                @for (choice of choices(); track choice.key) {
                  <et-select-option [value]="choice.key" [label]="choice.label">{{ choice.label }}</et-select-option>
                }
              </et-select>
            </et-form-field>
          </div>
        }
      </div>
      @if (loaded.error(); as error) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ error }}</p>
      } @else if (!loaded.hasValue() || looksPending()) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-loading>Lädt…</p>
      } @else if (partView() && !pick()) {
        <et-direction-cell
          [direction]="cellDirection()"
          [sketchKey]="sketchKey()"
          [frameWidth]="frame()?.width ?? null"
          [attr.data-width]="frame()?.name ?? null"
          headless
          fitToStage
        />
      } @else if (grid().problem; as problem) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ problem }}</p>
      } @else {
        @let summary = direction();
        @if (summary.description || summary.cost) {
          <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
            @if (summary.description; as description) {
              <p class="m-0" data-direction-description>{{ description }}</p>
            }
            @if (summary.cost; as cost) {
              <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
            }
          </div>
        }
        @if (stateValues(); as values) {
          <div
            [attr.aria-label]="STATE_INPUT"
            [attr.data-switch]="STATE_INPUT"
            class="flex flex-wrap items-center gap-space-1"
            data-grid-state
            role="group"
          >
            <span class="min-w-16 text-ui-xs text-et-surface-text-muted">{{ STATE_INPUT }}</span>
            @for (value of values; track $index) {
              <button
                [pressed]="stateValue() === value"
                (click)="pickedState.set(value)"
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
        <et-round-grid [rows]="grid().rows" [columns]="grid().columns">
          <ng-template let-row etGridRowHead>
            <span class="p-space-3 font-ui-medium text-ui-xs text-et-surface-text" data-axis-row>{{ row.label }}</span>
          </ng-template>
          <ng-template let-row let-column="column" etGridCell>
            @let cell = cellOf(row.key, column.key);
            @if (cell) {
              <et-direction-cell
                [direction]="cellDirection()"
                [sketchKey]="sketchKey()"
                [fixedValues]="valuesOf(cell.fixedValues)"
                [fixedTheme]="cell.fixedTheme"
                [frameWidth]="cell.fixedWidth"
                [attr.data-width]="cell.fixedWidthName"
                [fixedInteraction]="interaction()"
                [fitToStage]="cell.fitsStage"
                [class]="CELL_CLASS"
                headless
              />
            }
          </ng-template>
        </et-round-grid>
      }
      @if (loaded.hasValue()) {
        <div class="invisible fixed top-0 -left-[100000px]" aria-hidden="true" inert data-look-probes>
          @for (probe of probes(); track $index) {
            <et-direction-cell
              [direction]="cellDirection()"
              [sketchKey]="sketchKey()"
              [fixedValues]="probe.values"
              [frameWidth]="probe.width"
              [fixedInteraction]="interaction()"
              [lookThemes]="lookThemes()"
              [class]="CELL_CLASS"
              (looks)="reportLooks($index, $event)"
              headless
            />
          }
        </div>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    BUTTON_IMPORTS,
    FORM_FIELD_IMPORTS,
    SELECT_IMPORTS,
    RoundGridComponent,
    GridRowHeadDirective,
    GridCellDirective,
    DirectionCellComponent,
  ],
})
export class AxisGridComponent {
  private parentInjector = inject(Injector);
  public direction = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  /** The rebuild scope: its interaction for every cell, and each input whose value differs between its base forms. */
  public scope = input<SketchScope | null>(null);

  /** The product widths of a page work-out; two or more make the width an axis. */
  public widths = input<AxisWidth[]>([]);

  /** A merged part: one state switch above the grid sets every cell, and the grid starts with its first input × width. */
  public partView = input(false, { transform: booleanAttribute });

  /** A merged part shown as one cell in this width, with no axes to pick. */
  public frame = input<AxisWidth | null>(null);

  /** The picked axes; null starts with the width alone, else the first input as rows and the theme as columns. */
  public axes = model<AxisPick | null>(null);

  protected readonly STATE_INPUT = STATE_INPUT;
  protected readonly CELL_CLASS =
    '[&_[data-direction-root]>:not(style)]:block [&_[data-direction-root]>:not(style)]:bg-[var(--et-surface-background-solid,var(--et-surface-background))] [&_[data-direction-root]>:not(style)]:p-space-3';
  protected cellDirection = computed(() => ({ ...this.direction(), description: null, cost: null }));

  private source = computed(
    () => {
      const { entry, host, themes, iconOverrides } = this.direction();

      return entry
        ? { entry, host: host ?? null, changedAt: 0, productThemes: themes, iconOverrides: iconOverrides ?? [] }
        : undefined;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected loaded = resource({
    params: () => this.source(),
    loader: ({ params }) => loadDirection(params, this.parentInjector),
  });

  protected interaction = computed(() => {
    const scope = this.scope();

    return scope ? scopeInteractionOf(scope) : null;
  });
  protected lookThemes = computed(
    () => {
      const loaded = this.loaded.hasValue() ? this.loaded.value() : null;

      return themeValuesOf(productThemesOf(loaded?.themes ?? null)).map(({ theme }) => theme);
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected stateValues = computed(() => {
    const values = this.partView() && this.loaded.hasValue() ? this.loaded.value()?.switches?.[STATE_INPUT] : null;

    return values?.length ? values.map(String) : null;
  });
  protected probes = computed(
    () => {
      if (this.frame() || this.lookThemes().length < 2) return [];

      const widths = this.widths();
      const narrowest = widths.reduce<AxisWidth | null>(
        (min, width) => (min && min.width <= width.width ? min : width),
        null,
      );
      const inputs = this.choicesWith(null).filter(({ key }) => key !== THEME_AXIS && key !== WIDTH_AXIS);
      const values: SwitchValues[] = [
        {},
        ...inputs.flatMap((choice) => choice.values.map((value) => value.values)),
        ...(this.stateValues() ?? []).map((state) => ({ [STATE_INPUT]: state })),
      ];

      return [
        ...values.map((probe) => ({ values: probe, width: narrowest?.width ?? null })),
        ...widths.filter((width) => width !== narrowest).map((width) => ({ values: {}, width: width.width })),
      ];
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private probedLooks = linkedSignal<unknown, (string[] | undefined)[]>({
    source: this.probes,
    computation: () => [],
  });
  private themeLooks = computed(() => {
    const probes = this.probes();
    const looks = this.probedLooks();

    if (!probes.length) return null;

    return probes.every((_, index) => looks[index]) ? (looks as string[][]) : undefined;
  });
  protected looksPending = computed(() => this.themeLooks() === undefined);
  protected choices = computed(() => this.choicesWith(this.themeLooks() ?? null));
  protected pick = computed<AxisPick | null>(
    () => this.axes() ?? (this.frame() ? null : (this.partView() ? partAxesOf : defaultAxesOf)(this.choices())),
  );
  protected pickedState = signal<string | null>(null);
  protected stateValue = computed(() => {
    const values = this.stateValues();
    const picked = this.pickedState();

    return values ? (picked && values.includes(picked) ? picked : values[0]) : null;
  });
  protected selects = computed(() => (this.frame() ? [] : axisSelectsOf(this.pick())));
  protected grid = computed(() => {
    const pick = this.pick();

    return pick
      ? axisGridOf(this.choices(), pick, this.widths())
      : { rows: [], columns: [], cells: [], problem: 'Der Teil hat zu wenige Achsen für ein Raster.' };
  });
  private cells = computed(
    () => new Map(this.grid().cells.map((cell) => [`${cell.row.key}|${cell.column.key}`, cell] as const)),
  );
  protected valuesOf(fixed: SwitchValues | null) {
    const state = this.stateValue();

    return state ? { ...fixed, [STATE_INPUT]: state } : fixed;
  }
  protected cellOf(rowKey: string, columnKey: string) {
    return this.cells().get(`${rowKey}|${columnKey}`) ?? null;
  }

  protected reportLooks(index: number, looks: string[]) {
    this.probedLooks.update((all) => Object.assign([...all], { [index]: looks }));
  }

  protected choose(side: keyof AxisPick, value: unknown) {
    const pick = this.pick();

    if (typeof value !== 'string' || !pick) return;

    this.axes.set(axisPickAfter(pick, side, value));
  }

  private choicesWith(themeLooks: string[][] | null) {
    const loaded = this.loaded.hasValue() ? this.loaded.value() : null;

    const switches = loaded?.switches ?? null;

    return axisChoicesOf(
      switches && this.partView()
        ? Object.fromEntries(Object.entries(switches).filter(([key]) => key !== STATE_INPUT))
        : switches,
      productThemesOf(loaded?.themes ?? null),
      this.scope()?.forms.map(({ inputs }) => inputs),
      this.widths(),
      themeLooks,
    );
  }
}
