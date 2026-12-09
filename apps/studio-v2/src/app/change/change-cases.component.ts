import {
  Component,
  computed,
  createComponent,
  CSP_NONCE,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  output,
  resource,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { injectRenderer } from '@ethlete/core';
import { DirectionCellComponent } from '../direction-cell.component';
import { onDirectionChange } from '../direction-changes';
import { inputsOnly, switchCombinationsOf, SwitchValues } from '../direction-switches';
import { LoadedDirection, loadDirection, timeOf } from '../direction-themes';
import { DirectionNote } from '../direction-cell.component';
import { DirectionSummary, NoteSummary } from '../sketch.types';
import { ChangeCaseDrawings, ChangeCaseEntry, changeCaseListOf } from './change-case-list.mjs';
import { renderFingerprintOf } from './render-fingerprint';

type ChangeCase = ChangeCaseEntry & { changed: boolean };

/**
 * Renders every case of a change before and after, and shows only the cases whose render differs. The cases are the
 * page's old `drawings` when it has a case inventory, else the switch combinations of the changed direction. While
 * `drawings` is undefined (still loading) it compares nothing.
 */
@Component({
  selector: 'et-change-cases',
  template: `
    @if (cases(); as all) {
      <p class="m-0 text-ui-sm text-et-surface-text" data-change-count>
        Geändert: {{ changed().length }} {{ changed().length === 1 ? 'Fall' : 'Fälle' }}
      </p>
      @for (group of changed(); track group.key) {
        <div [attr.data-change-case]="group.key" class="flex flex-col gap-space-2">
          <p class="m-0 text-ui-xs text-et-surface-text-muted">{{ group.key }}</p>
          @if (after().description || after().cost) {
            <div class="flex flex-col gap-space-1 text-ui-xs text-et-surface-text-muted">
              @if (after().description; as description) {
                <p class="m-0" data-direction-description>{{ description }}</p>
              }
              @if (after().cost; as cost) {
                <p class="m-0" data-direction-cost>Aufwand: {{ cost }}</p>
              }
            </div>
          }
          @for (item of group.items; track item.key; let first = $first) {
            <div [attr.data-change-width]="item.width" class="flex flex-col gap-space-1">
              @if (item.width !== null) {
                <p class="m-0 text-ui-xs text-et-surface-text-muted">{{ item.label }}</p>
              }
              <div class="flex items-start gap-space-2">
                <et-direction-cell
                  [direction]="cellBefore()"
                  [sketchKey]="sketchKey() + ':vorher'"
                  [fixedValues]="item.values"
                  [frameWidth]="item.width"
                  label="vorher"
                />
                <et-direction-cell
                  [direction]="cellAfter()"
                  [sketchKey]="sketchKey() + ':nachher'"
                  [fixedValues]="item.values"
                  [frameWidth]="item.width"
                  [notes]="notes()"
                  [notable]="first"
                  (note)="note.emit($event)"
                  label="nachher"
                />
              </div>
            </div>
          }
        </div>
      }
      <p class="m-0 text-ui-sm text-et-surface-text-muted" data-change-equal>
        Gleich: {{ equal().length ? equal().join(' · ') : 'keine' }}
      </p>
    } @else if (failure(); as message) {
      <p class="m-0 text-ui-sm text-et-surface-text-muted" role="alert">{{ message }}</p>
    } @else {
      <p class="m-0 text-ui-sm text-et-surface-text-muted">Vergleicht die Fälle …</p>
    }
    <div #probe class="pointer-events-none invisible absolute top-0 -left-[100000px] w-max" aria-hidden="true"></div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [DirectionCellComponent],
  host: { class: 'relative flex flex-col gap-space-3', 'data-change-cases': '' },
})
export class ChangeCasesComponent {
  private parentInjector = inject(Injector);
  private environmentInjector = inject(EnvironmentInjector);
  private renderer = injectRenderer();
  private nonce = inject(CSP_NONCE, { optional: true });

  public before = input.required<DirectionSummary>();
  public after = input.required<DirectionSummary>();
  public sketchKey = input.required<string>();
  public notes = input<NoteSummary[]>([]);
  public drawings = input<ChangeCaseDrawings | null | undefined>(null);
  /** The container widths the part's users draw it in; each switch combination is compared once per width. */
  public widths = input<readonly number[]>([]);
  public settle = output<string | null>();
  public note = output<DirectionNote>();
  private probe = viewChild.required<ElementRef<HTMLElement>>('probe');

  private widthList = computed(() => this.widths(), {
    equal: (a, b) => a.length === b.length && a.every((width, index) => width === b[index]),
  });
  private changedAt = signal(Date.now());

  protected cases = signal<ChangeCase[] | null>(null);
  protected failure = signal<string | null>(null);
  protected cellBefore = computed(() => ({ ...this.before(), description: null, cost: null }));
  protected cellAfter = computed(() => ({ ...this.after(), description: null, cost: null }));
  private groups = computed(() => {
    const groups = new Map<string, ChangeCase[]>();

    for (const item of this.cases() ?? []) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);

    return [...groups].map(([key, items]) => ({ key, items, changed: items.some((item) => item.changed) }));
  });
  protected changed = computed(() => this.groups().filter((group) => group.changed));
  protected equal = computed(() =>
    this.groups()
      .filter((group) => !group.changed)
      .map((group) => group.key),
  );

  private pair = resource({
    params: () => {
      const before = this.before().entry;
      const after = this.after().entry;

      return before && after
        ? {
            before,
            beforeChangedAt: timeOf(this.before().changedAt),
            after,
            changedAt: this.changedAt(),
            productThemes: this.after().themes,
          }
        : undefined;
    },
    loader: ({ params }) =>
      Promise.all([
        loadDirection({ ...params, entry: params.before, changedAt: params.beforeChangedAt }, this.parentInjector),
        loadDirection({ ...params, entry: params.after }, this.parentInjector),
      ]),
  });

  private comparison = computed(() => `${this.sketchKey()}:${this.after().key}`);
  private resolvedFor = signal<string | null>(null);

  constructor() {
    onDirectionChange((folder) => {
      if (this.after().entry?.startsWith(`${folder}/`)) this.changedAt.set(Date.now());
    });

    effect(() => this.settle.emit(this.resolvedFor() === this.comparison() ? this.comparison() : null));

    effect(() => {
      const probe = this.probe().nativeElement;

      if (this.pair.error()) {
        return untracked(() => {
          this.failure.set(String(this.pair.error()));
          this.resolvedFor.set(this.comparison());
        });
      }
      const drawings = this.drawings();
      const widths = this.widthList();
      if (!this.pair.hasValue() || drawings === undefined) return;

      const pair = this.pair.value();

      untracked(() => {
        try {
          this.cases.set(this.compare({ probe, pair, drawings, widths }));
          this.failure.set(null);
        } catch (error) {
          this.cases.set(null);
          this.failure.set(`Der Vergleich wirft: ${error instanceof Error ? error.message : String(error)}`);
        }

        this.resolvedFor.set(this.comparison());
      });
    });
  }

  private compare({
    probe,
    pair: [before, after],
    drawings,
    widths,
  }: {
    probe: HTMLElement;
    pair: [LoadedDirection, LoadedDirection];
    drawings: ChangeCaseDrawings | null;
    widths: readonly number[];
  }): ChangeCase[] {
    return changeCaseListOf(switchCombinationsOf(after.switches ?? {}), drawings, widths).map((item) => ({
      ...item,
      changed:
        this.fingerprintOf({ probe, loaded: before, values: item.values, width: item.width }) !==
        this.fingerprintOf({ probe, loaded: after, values: item.values, width: item.width }),
    }));
  }

  private fingerprintOf({
    probe,
    loaded,
    values,
    width,
  }: {
    probe: HTMLElement;
    loaded: LoadedDirection;
    values: SwitchValues;
    width: number | null;
  }) {
    const scope = this.renderer.createElement('div');

    if (width !== null) {
      this.renderer.setStyle(scope, { width: `${width}px`, containerType: 'inline-size' });
    }

    if (loaded.themeStyles) {
      const style = this.renderer.createElement('style');

      if (this.nonce) this.renderer.setAttribute(style, 'nonce', this.nonce);
      this.renderer.setTextContent(style, loaded.themeStyles);
      this.renderer.appendChild(scope, style);
    }
    this.renderer.appendChild(probe, scope);

    const ref = createComponent(loaded.type, {
      environmentInjector: this.environmentInjector,
      elementInjector: loaded.injector,
    });

    try {
      for (const [key, value] of Object.entries(inputsOnly(loaded.type, values))) ref.setInput(key, value);
      this.renderer.appendChild(scope, ref.location.nativeElement);
      ref.changeDetectorRef.detectChanges();

      return renderFingerprintOf(ref.location.nativeElement);
    } finally {
      ref.destroy();
      this.renderer.removeChild(probe, scope);
    }
  }
}
