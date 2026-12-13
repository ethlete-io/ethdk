import {
  booleanAttribute,
  Component,
  computed,
  inject,
  Injector,
  input,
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
} from './axis-rows.mjs';
import { caseFrameGroupOf } from './case-frame-group';
import { DirectionCellComponent } from './direction-cell.component';
import { SwitchValues } from './direction-switches';
import { loadDirection, productThemesOf } from './direction-themes';
import { cellDirectionOf } from './grid-head-hints.mjs';
import { withCounts } from './layout-hint.mjs';
import { GridCellDirective, GridRowHeadDirective, RoundGridComponent } from './round-grid.component';
import { scopeInteractionOf } from './scope-rows.mjs';
import { DirectionSummary, SketchScope } from './sketch.types';

const SINGLE_CELL = 'single';

/** A direction in a grid whose rows and columns are any input of the part or the theme, picked in two selects. */
@Component({
  selector: 'et-axis-grid',
  template: `
    <div class="flex flex-col gap-space-4" data-axis-grid>
      <div class="flex flex-wrap gap-space-3">
        @if (singleChoice(); as only) {
          <span class="text-ui-sm font-ui-medium text-et-surface-text" data-axis-label>{{ only.label }}</span>
        } @else {
          @for (side of selects(); track side.key) {
            <div class="w-60">
              <et-form-field size="sm" labelMode="static">
                <et-label>{{ side.label }}</et-label>
                <et-select
                  [value]="pick()?.[side.key] ?? null"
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
        }
      </div>
      @if (loaded.error(); as error) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ error }}</p>
      } @else if (!loaded.hasValue()) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-loading>Lädt…</p>
      } @else if (partView() && !pick()) {
        <et-direction-cell
          [direction]="singleDirection()"
          [sketchKey]="sketchKey()"
          [frameWidth]="frame()?.width ?? caseFrame.width()"
          [attr.data-width]="frame()?.name ?? null"
          [class]="frame() ? 'has-[[data-direction-blank]]:hidden' : ''"
          (intrinsicWidth)="caseFrame.report(SINGLE_CELL, $event)"
          headless
          reportsWidth
          fitToStage
        />
      } @else if (grid().problem; as problem) {
        <p class="text-ui-sm text-et-surface-text-muted" data-axis-problem>{{ problem }}</p>
      } @else {
        @let summary = direction();
        @if (summary.description || summary.cost || headHints().length) {
          <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
            @if (summary.description; as description) {
              <p class="m-0" data-direction-description>{{ description }}</p>
            }
            @if (summary.cost; as cost) {
              <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
            }
            @for (hint of headHints(); track hint) {
              <p class="m-0" data-direction-ready-hint>{{ hint }}</p>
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
                [frameWidth]="cell.fixedWidth ?? caseFrame.width()"
                [attr.data-width]="cell.fixedWidthName"
                [fixedInteraction]="interaction()"
                [fitToStage]="cell.fitsStage"
                (intrinsicWidth)="caseFrame.report(row.key + '|' + column.key, $event)"
                class="[&_[data-direction-root]>:not(style)]:block [&_[data-direction-root]>:not(style)]:bg-[var(--et-surface-background-solid,var(--et-surface-background))] [&_[data-direction-root]>:not(style)]:p-space-3"
                reportsWidth
                headless
              />
            }
          </ng-template>
        </et-round-grid>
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
  public frame = input<Pick<AxisWidth, 'name' | 'width'> | null>(null);

  /** The picked axes; null starts with the width alone, else the first input as rows and the theme as columns. */
  public axes = model<AxisPick | null>(null);

  protected readonly STATE_INPUT = STATE_INPUT;
  protected readonly SINGLE_CELL = SINGLE_CELL;
  protected cellDirection = computed(() => cellDirectionOf(this.direction()));
  protected singleDirection = computed(() => ({ ...this.cellDirection(), readyHints: this.direction().readyHints }));
  protected headHints = computed(() => withCounts(this.direction().readyHints ?? []));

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
  protected stateValues = computed(() => {
    const values = this.partView() && this.loaded.hasValue() ? this.loaded.value()?.switches?.[STATE_INPUT] : null;

    return values?.length ? values.map(String) : null;
  });
  protected choices = computed(() => {
    const loaded = this.loaded.hasValue() ? this.loaded.value() : null;

    const switches = loaded?.switches ?? null;

    return axisChoicesOf(
      switches && this.partView()
        ? Object.fromEntries(Object.entries(switches).filter(([key]) => key !== STATE_INPUT))
        : switches,
      productThemesOf(loaded?.themes ?? null),
      this.scope()?.forms.map(({ inputs }) => inputs),
      this.widths(),
      this.direction().themeUse ?? { surfaces: [], colors: [] },
    );
  });
  protected pick = computed<AxisPick | null>(
    () => this.axes() ?? (this.frame() ? null : (this.partView() ? partAxesOf : defaultAxesOf)(this.choices())),
  );
  protected pickedState = signal<string | null>(null);
  protected stateValue = computed(() => {
    const values = this.stateValues();
    const picked = this.pickedState();

    return values ? (picked && values.includes(picked) ? picked : values[0]) : null;
  });
  protected singleChoice = computed(() => {
    const choices = this.choices();

    return !this.frame() && choices.length === 1 ? choices[0] : null;
  });
  protected selects = computed(() => (this.frame() ? [] : axisSelectsOf(this.pick())));
  protected grid = computed(() => {
    const pick = this.pick();

    return pick
      ? axisGridOf(this.choices(), pick, this.widths())
      : { rows: [], columns: [], cells: [], problem: 'Der Teil hat zu wenige Achsen für ein Raster.' };
  });
  private caseFrameKeys = computed(() => {
    if (this.partView() && !this.pick()) return this.frame() ? [] : [SINGLE_CELL];

    return this.grid()
      .cells.filter(({ fixedWidth }) => fixedWidth === null)
      .map(({ row, column }) => `${row.key}|${column.key}`);
  });
  protected caseFrame = caseFrameGroupOf({
    keys: this.caseFrameKeys,
    signature: () => JSON.stringify([this.source(), this.caseFrameKeys(), this.stateValue(), this.interaction()]),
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

  protected choose(side: keyof AxisPick, value: unknown) {
    const pick = this.pick();

    if (typeof value !== 'string' || !pick) return;

    this.axes.set(axisPickAfter(pick, side, value));
  }
}
