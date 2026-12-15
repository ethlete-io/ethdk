import { COLOURS_PART } from '../foundations.mjs';
import {
  booleanAttribute,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  resource,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import { signalElementIntersection } from '@ethlete/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  catchError,
  concat,
  concatMap,
  defaultIfEmpty,
  defer,
  EMPTY,
  filter,
  fromEvent,
  map,
  Observable,
  of,
  reduce,
  scan,
  switchMap,
  tap,
} from 'rxjs';
import { sampleCaseLabelOf, STATE_INPUT } from '../axis-rows.mjs';
import { DirectionCellComponent } from '../direction-cell.component';
import { onDirectionChange } from '../direction-changes';
import { switchCombinationsOf } from '../direction-switches';
import { LoadedDirection, loadDirection } from '../direction-themes';
import { pairParamsOf, sameLoadParams } from '../same-load-params.mjs';
import { DirectionNote } from '../direction-cell.component';
import { DirectionSummary, NoteSummary } from '../sketch.types';
import { switchLabelOf } from '../switch-failures.mjs';
import { ChangeCaseDrawings, ChangeCaseEntry, changeCaseListOf, onePerState } from './change-case-list.mjs';
import { injectCaseWidths, injectCompareCaseRenders } from './case-fingerprint';
import { CaseInteraction } from './case-interaction';
import { PreviewCaseInteractionDirective } from './preview-case-interaction.directive';
import { freshFontFaces } from './fonts-settled.mjs';
import { batchesOf, COMPARE_BATCH, timeSliced } from './time-sliced.mjs';

type ChangeCase = ChangeCaseEntry & { changed: boolean; interaction: CaseInteraction | null };
type CompareRequest = {
  comparison: string;
  probe: HTMLElement;
  pair: [LoadedDirection, LoadedDirection];
  drawings: ChangeCaseDrawings | null;
  widths: readonly number[];
};
type ComparedSoFar = { cases: ChangeCase[] | null; widest: number | null; done: number; total: number };

const WIDTH_BATCH = 10;

const STATE_LABELS = { hover: 'Hover', 'focus-visible': 'Sichtbarer Fokus', active: 'Gedrückt' };

/**
 * Renders every case of a change before and after, and shows only the cases whose render differs. The cases are the
 * page's old `drawings` when it has a case inventory, else the switch combinations of the changed direction. While
 * `drawings` is undefined (still loading) it compares nothing. It compares in time slices and shows each changed case
 * as soon as it is compared; the count, the equal cases and `settle` follow once every case is compared.
 */
@Component({
  selector: 'et-change-cases',
  template: `
    @if (cases()) {
      @if (progress(); as step) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted" data-change-comparing>
          Vergleicht die Fälle … {{ step.done }} von {{ step.total }}
        </p>
      } @else {
        <p class="m-0 text-ui-sm text-et-surface-text" data-change-count>
          Geändert: {{ changed().length }} {{ changed().length === 1 ? 'Fall' : 'Fälle' }}
        </p>
      }
      @if ((changed().length && (after().description || after().cost)) || after().drawnProblems?.length) {
        <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
          @if (changed().length && after().description; as description) {
            <p class="m-0" data-direction-description>{{ description }}</p>
          }
          @if (changed().length && after().cost; as cost) {
            <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
          }
          @for (problem of after().drawnProblems ?? []; track problem) {
            <p class="m-0 w-fit text-et-tone-fill" role="status" data-direction-drawn-problem>
              Zeichenfehler: {{ problem }}
            </p>
          }
        </div>
      }
      @for (group of changed(); track group.key) {
        <div
          [attr.data-change-case]="group.key"
          [attr.data-change-state]="group.state"
          class="flex flex-col gap-space-2"
        >
          <p class="m-0 text-ui-xs text-et-surface-text-muted">{{ group.key }}</p>
          @for (item of group.items; track item.key; let first = $first) {
            <div [attr.data-change-width]="item.width" class="flex flex-col gap-space-1">
              @if (item.width !== null || item.interaction) {
                <p class="m-0 text-ui-xs text-et-surface-text-muted">{{ item.label }}</p>
              }
              <div
                #slot
                [attr.data-change-slot]="item.key"
                [style.min-height.rem]="mounted().has(item.key) ? null : 16"
                class="flex items-start gap-space-2"
              >
                @if (mounted().has(item.key)) {
                  <et-direction-cell
                    [direction]="cellBefore()"
                    [foundationPart]="foundationPart()"
                    [sketchKey]="sketchKey() + ':vorher'"
                    [fixedValues]="item.values"
                    [etPreviewCaseInteraction]="item.interaction"
                    [cropTarget]="item.interaction?.path ?? null"
                    [frameWidth]="item.width ?? huggedWidth()"
                    [rowShare]="2"
                    (naturalWidth)="keepBeforeWidth(item.key, $event)"
                    label="vorher"
                    fitToRow
                  />
                  <et-direction-cell
                    [direction]="cellAfter()"
                    [foundationPart]="foundationPart()"
                    [sketchKey]="sketchKey() + ':nachher'"
                    [fixedValues]="item.values"
                    [etPreviewCaseInteraction]="item.interaction"
                    [cropTarget]="item.interaction?.path ?? null"
                    [frameWidth]="item.width ?? huggedWidth() ?? beforeWidths()[item.key] ?? null"
                    [notes]="notes()"
                    [notable]="first"
                    [rowShare]="2"
                    (note)="note.emit($event)"
                    label="nachher"
                    fitToRow
                  />
                }
              </div>
            </div>
          }
        </div>
      }
      @if (!progress() && (groups().length > 1 || !changed().length)) {
        <details class="m-0 min-w-0 text-ui-sm text-et-surface-text-muted" data-change-equal>
          <summary class="cursor-pointer">
            Gleich: {{ equal().length ? equal().length + (equal().length === 1 ? ' Fall' : ' Fälle') : 'keine' }}
          </summary>
          @if (equal().length) {
            <p class="m-0 mt-space-1 flex flex-wrap gap-x-space-2 gap-y-space-1 break-words" data-change-equal-names>
              @for (name of equal(); track name) {
                <span class="min-w-0 break-words">{{ name }}</span>
              }
            </p>
          }
        </details>
      }
    } @else if (failure(); as message) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert">{{ message }}</p>
    } @else {
      <p class="m-0 text-ui-sm text-et-surface-text-muted">Vergleicht die Fälle …</p>
    }
    @if ((cases() && !progress() && !changed().length) || failure()) {
      <et-direction-cell
        [direction]="cellAfter()"
        [foundationPart]="foundationPart()"
        [sketchKey]="sketchKey() + ':nachher'"
        [notes]="notes()"
        [frameWidth]="huggedWidth() ?? widths()[0] ?? productWidth()"
        (note)="note.emit($event)"
        fitToRow
        data-change-unchanged
        notable
        label="nachher"
      />
    }
    <div #probe class="pointer-events-none invisible absolute top-0 -left-[100000px] w-max" aria-hidden="true"></div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent, PreviewCaseInteractionDirective],
  host: { class: 'relative flex flex-col gap-space-3', 'data-change-cases': '' },
})
export class ChangeCasesComponent {
  private parentInjector = inject(Injector);
  private document = inject(DOCUMENT);
  private compareRenders = injectCompareCaseRenders();
  private measureWidths = injectCaseWidths();

  public before = input.required<DirectionSummary>();
  public after = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  public foundationPart = input<string | null>(null);
  public notes = input<NoteSummary[]>([]);
  public drawings = input<ChangeCaseDrawings | null | undefined>(null);
  /** The container widths the part's users draw it in; each switch combination is compared once per width. */
  public widths = input<readonly number[]>([]);
  /** The widest product width; the replacement drawing falls back to it when `widths` is empty. */
  public productWidth = input<number | null>(null);
  /** Frames every case without a container width at the widest of them, as the part's case view does. */
  public hugCases = input(false, { transform: booleanAttribute });
  public settle = output<string | null>();
  public note = output<DirectionNote>();
  private probe = viewChild.required<ElementRef<HTMLElement>>('probe');
  private slots = viewChildren<ElementRef<HTMLElement>>('slot');
  private slotIntersections = signalElementIntersection(this.slots);
  private visibleSlots = computed(() =>
    this.slotIntersections()
      .filter((entry) => entry.isIntersecting)
      .map((entry) => entry.target.getAttribute('data-change-slot')),
  );
  protected mounted = signal<ReadonlySet<string>>(new Set());
  protected beforeWidths = signal<Readonly<Record<string, number>>>({});
  private widestCase = signal<number | null>(null);
  private widest$: Observable<number | null> | null = null;
  protected huggedWidth = computed(() => (this.hugCases() ? this.widestCase() : null));

  private widthList = computed(() => this.widths(), {
    equal: (a, b) => a.length === b.length && a.every((width, index) => width === b[index]),
  });
  private changedAt = signal(Date.now());

  protected cases = signal<ChangeCase[] | null>(null);
  protected progress = signal<{ done: number; total: number } | null>(null);
  protected failure = signal<string | null>(null);
  protected cellBefore = computed(() => ({ ...this.before(), description: null, cost: null, drawnProblems: [] }));
  protected cellAfter = computed(() => ({ ...this.after(), description: null, cost: null, drawnProblems: [] }));
  protected groups = computed(() => {
    const groups = new Map<string, ChangeCase[]>();

    for (const item of this.cases() ?? []) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);

    return [...groups].map(([key, items]) => ({
      key,
      items,
      changed: items.some((item) => item.changed),
      state: items[0]?.interaction?.state ?? null,
    }));
  });
  protected changed = computed(() => this.groups().filter((group) => group.changed));
  protected equal = computed(() =>
    this.groups()
      .filter((group) => !group.changed)
      .map((group) => group.key),
  );

  private pairParams = computed(() => pairParamsOf(this.before(), this.after(), this.changedAt()), {
    equal: sameLoadParams,
  });
  private pair = resource({
    params: () => this.pairParams(),
    loader: ({ params }) =>
      Promise.all([
        loadDirection(
          { entry: params.before, changedAt: params.beforeChangedAt, productThemes: params.beforeThemes },
          this.parentInjector,
        ),
        loadDirection(
          { entry: params.after, changedAt: params.changedAt, productThemes: params.afterThemes },
          this.parentInjector,
        ),
      ]),
  });

  private comparison = computed(() => `${this.sketchKey()}:${this.after().key}`);
  private resolvedFor = signal<string | null>(null);
  private comparedFor: unknown[] | null = null;
  private request = signal<CompareRequest | null>(null);

  constructor() {
    onDirectionChange((folder) => {
      if (this.after().entry?.startsWith(`${folder}/`)) this.changedAt.set(Date.now());
    });

    effect((onCleanup) => {
      const mounted = this.mounted();
      const next = this.visibleSlots().find((key) => key !== null && !mounted.has(key));
      if (!next) return;

      const request = requestAnimationFrame(() => this.mounted.set(new Set([...mounted, next])));

      onCleanup(() => cancelAnimationFrame(request));
    });

    effect(() => this.settle.emit(this.resolvedFor() === this.comparison() ? this.comparison() : null));

    effect(() => {
      const probe = this.probe().nativeElement;

      if (this.pair.error()) {
        this.comparedFor = null;
        this.request.set(null);

        return untracked(() => {
          this.failure.set(String(this.pair.error()));
          this.resolvedFor.set(this.comparison());
        });
      }
      const drawings = this.drawings();
      const widths = this.widthList();
      if (!this.pair.hasValue() || drawings === undefined) return;

      const pair = this.pair.value();
      const comparedFor = [
        this.comparison(),
        ...pair.flatMap(({ type, themeStyles }) => [type, themeStyles]),
        JSON.stringify(drawings),
        widths.join(),
      ];

      if (this.comparedFor?.every((part, index) => part === comparedFor[index])) return;
      this.comparedFor = comparedFor;

      this.request.set({ comparison: untracked(this.comparison), probe, pair, drawings, widths });
    });

    toObservable(this.request)
      .pipe(
        switchMap((request) => (request ? this.comparedCases(request) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe();

    // The hidden probe never loads a web font itself: it measures with the fallback until a shown cell loads it.
    // Mounting the probe fires loadingdone again for faces that are already loaded; re-measuring on it loops.
    const fresh = freshFontFaces();
    fromEvent<FontFaceSetLoadEvent>(this.document.fonts, 'loadingdone')
      .pipe(
        filter((event) => fresh(event.fontfaces)),
        switchMap(() => this.widest$ ?? EMPTY),
        tap((widest) => this.widestCase.set(widest)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected keepBeforeWidth(key: string, width: number) {
    if (this.beforeWidths()[key] !== width) this.beforeWidths.update((widths) => ({ ...widths, [key]: width }));
  }

  private comparedCases(request: CompareRequest) {
    this.resolvedFor.set(null);

    return this.compare(request).pipe(
      tap({
        next: ({ cases, widest, done, total }) => {
          if (cases) {
            this.widestCase.set(widest);
            this.cases.set(cases);
          }
          this.progress.set(done < total ? { done, total } : null);
        },
        complete: () => {
          this.progress.set(null);
          this.failure.set(null);
          this.resolvedFor.set(request.comparison);
        },
      }),
      catchError((error: unknown) => {
        this.cases.set(null);
        this.progress.set(null);
        this.widestCase.set(null);
        this.failure.set(`Der Vergleich wirft: ${error instanceof Error ? error.message : String(error)}`);
        this.resolvedFor.set(request.comparison);

        return EMPTY;
      }),
    );
  }

  private compare({ probe, pair: [before, after], drawings, widths }: CompareRequest): Observable<ComparedSoFar> {
    return defer(() => {
      const switches = Object.fromEntries(
        Object.entries(after.switches ?? {}).filter(([key]) => !after.stateTarget || key !== STATE_INPUT),
      );
      const paletteChanged = this.foundationPart() === COLOURS_PART && before.themeStyles !== after.themeStyles;
      const items = changeCaseListOf(
        switchCombinationsOf(switches),
        drawings,
        widths,
        this.foundationPart(),
        (values) => switchLabelOf(values, sampleCaseLabelOf),
      );
      const scales = [this.before().scale, this.after().scale] as const;
      const renders = ({ values, width }: ChangeCaseEntry) =>
        [
          { probe, loaded: before, values, width, scale: scales[0] },
          { probe, loaded: after, values, width, scale: scales[1] },
        ] as const;
      const rowsOf = (
        item: ChangeCaseEntry,
        { changed, interactions }: { changed: boolean; interactions: CaseInteraction[] },
      ): ChangeCase[] => [
        { ...item, changed: changed || paletteChanged, interaction: null },
        ...onePerState(interactions).map((interaction) => ({
          ...item,
          key: `${item.key}/${interaction.state}/${interaction.path.join('.')}`,
          group:
            item.group === 'Grundfall'
              ? STATE_LABELS[interaction.state]
              : `${item.group} · ${STATE_LABELS[interaction.state]}`,
          label: [item.width === null ? null : item.label, interaction.label].filter(Boolean).join(' · '),
          changed: true,
          interaction,
        })),
      ];
      const casesOf = (batch: ChangeCaseEntry[]) => {
        const results = this.compareRenders(batch.map(renders));

        return batch.flatMap((item, index) => {
          const result = results[index];

          return result ? rowsOf(item, result) : [];
        });
      };

      const compared = { cases: [] as ChangeCase[], done: 0, total: items.length };
      const unframed = this.hugCases() ? items.filter(({ width }) => width === null) : [];
      const widest$ = timeSliced(batchesOf(unframed, WIDTH_BATCH), (batch) =>
        Math.max(...this.measureWidths(batch.flatMap(renders))),
      ).pipe(
        reduce((widest, slice) => Math.max(widest, ...slice), 0),
        map((widest) => (widest > 0 ? widest : null)),
      );
      this.widest$ = widest$;

      return concat(
        of({ ...compared, cases: null, widest: null }),
        widest$.pipe(
          concatMap((widest) =>
            timeSliced(batchesOf(items, COMPARE_BATCH), (batch) => ({
              size: batch.length,
              cases: casesOf(batch),
            })).pipe(
              scan(
                (state, slice) => ({
                  ...state,
                  cases: [...state.cases, ...slice.flatMap(({ cases }) => cases)],
                  done: state.done + slice.reduce((sum, { size }) => sum + size, 0),
                }),
                { ...compared, widest },
              ),
              defaultIfEmpty({ ...compared, widest }),
            ),
          ),
        ),
      );
    });
  }
}
