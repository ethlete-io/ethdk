import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { ButtonComponent, SLIDER_IMPORTS } from '@ethlete/components';
import { DirectionCellComponent, DirectionNote } from './direction-cell.component';
import { FREE_WIDTH_FROM, FREE_WIDTH_TO, freeWidthOf } from './free-width.mjs';
import { PendingUse } from './pending-uses.mjs';
import { PartCase, PartCasesReply, PartTheme, samePartTheme } from './part-cases.types';
import { DirectionSummary, SketchSummary } from './sketch.types';

const FALLBACK_WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
];
const FREE = 'free';

export type PageCaseNote = DirectionNote & { caseId: string; theme: PartTheme };

/** A merged page at one width at a time (the product widths or a free one), one named state picked from its cases. */
@Component({
  selector: 'et-page-view',
  template: `
    <div class="mb-space-3 flex flex-wrap items-center gap-space-4" data-page-controls>
      <div class="flex items-center gap-space-1" role="group" aria-label="Breite">
        @for (width of widths(); track width.name) {
          <button
            [pressed]="shownWidthKey() === width.name"
            [attr.data-page-width]="width.width"
            [attr.title]="width.name"
            (click)="widthKey.set(width.name)"
            et-button
            type="button"
            size="sm"
            variant="outline"
            color="surface"
            pressedColor="brand"
          >
            {{ width.width }}
          </button>
        }
        <button
          [pressed]="shownWidthKey() === FREE"
          (click)="widthKey.set(FREE)"
          et-button
          type="button"
          size="sm"
          variant="outline"
          color="surface"
          pressedColor="brand"
          data-page-width="free"
        >
          frei
        </button>
      </div>
      @if (shownWidthKey() === FREE) {
        <et-slider
          [value]="freeWidth()"
          [min]="FROM"
          [max]="TO"
          (valueChange)="dragTo($event)"
          class="w-xl"
          aria-label="Breite frei"
          data-free-width-slider
        />
        <span class="font-ui-medium text-ui-xs text-et-surface-text tabular-nums" data-free-width-value
          >{{ freeWidth() }} px</span
        >
      }
      @if (states().length > 1) {
        <label class="flex items-center gap-space-2 text-ui-sm text-et-surface-text">
          Zustand
          <select
            #state
            (change)="stateKey.set(state.value)"
            class="rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-1 text-et-surface-text"
            data-page-state
          >
            @for (entry of states(); track entry.row) {
              <option [value]="entry.row" [selected]="entry.row === shown()?.row">{{ entry.row }}</option>
            }
          </select>
        </label>
      }
    </div>
    <div>
      @for (view of [preview()]; track view.key) {
        <et-direction-cell
          [attr.data-part-case]="view.caseId"
          [attr.data-width]="view.width"
          [direction]="view.direction"
          [label]="view.label"
          [fixedValues]="view.inputs"
          [fixedTheme]="view.theme"
          [fixedInteraction]="view.interaction"
          [frameWidth]="view.width"
          [frameHeight]="view.height"
          [sketchKey]="sketchKey()"
          [notes]="view.notes"
          (note)="noteCase(view, $event)"
          noteLabel="Notiz zur Seite"
          notable
          fitToRow
          headless
          data-page-cell
        />
      }
    </div>
    @for (pending of pendingUses(); track pending.part) {
      <p class="mt-space-3 mb-0 flex items-center gap-space-2 text-ui-sm text-et-surface-text" data-page-waits-for>
        Wartet auf
        <a
          [href]="'#' + sketchKeyOf(pending)"
          (click)="$event.preventDefault(); openSketch.emit(sketchKeyOf(pending))"
          class="text-et-surface-text underline"
          data-page-waits-for-link
        >
          {{ pending.sketch }}
        </a>
      </p>
    }
    @if (uses().length) {
      <section class="mt-space-4 flex flex-col gap-space-2" aria-label="Besteht aus" data-page-uses>
        <h3 class="m-0 font-ui-medium text-ui-sm text-et-surface-text">Besteht aus:</h3>
        <div class="flex flex-wrap gap-space-2">
          @for (used of uses(); track used) {
            <button
              (click)="openPart.emit(used)"
              et-button
              type="button"
              size="sm"
              variant="outline"
              color="surface"
              data-page-use
            >
              {{ used }}
            </button>
          }
        </div>
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ButtonComponent, SLIDER_IMPORTS, DirectionCellComponent],
  host: { class: 'mb-space-4 block' },
})
export class PageViewComponent {
  public page = input.required<string>();
  public direction = input.required<DirectionSummary>();
  public cases = input.required<PartCasesReply | null>();
  public productWidths = input.required<SketchSummary['widths']>();
  public uses = input<string[]>([]);
  public pendingUses = input<PendingUse[]>([]);

  public save = output<PageCaseNote>();
  public openPart = output<string>();
  public openSketch = output<string>();

  protected readonly FREE = FREE;
  protected readonly FROM = FREE_WIDTH_FROM;
  protected readonly TO = FREE_WIDTH_TO;

  protected widths = computed(() =>
    [...(this.productWidths().length ? this.productWidths() : FALLBACK_WIDTHS)].sort((a, b) => a.width - b.width),
  );
  protected widthKey = signal<string | null>(null);
  protected freeWidth = signal(1024);
  protected stateKey = signal<string | null>(null);

  protected sketchKey = computed(() => `${this.cases()?.product ?? ''}:${this.page().replaceAll('/', ':')}`);
  protected states = computed(() => {
    const rows = new Map<string, PartCase>();
    for (const cell of this.cases()?.cases ?? []) if (!rows.has(cell.row)) rows.set(cell.row, cell);

    return [...rows.values()];
  });
  protected shown = computed(() => {
    const states = this.states();

    return states.find(({ row }) => row === this.stateKey()) ?? states[0] ?? null;
  });
  protected shownWidthKey = computed(() => this.widthKey() ?? this.widths().at(-1)?.name);
  protected preview = computed(() => {
    const widths = this.widths();
    const key = this.shownWidthKey();
    const fixed = key === FREE ? null : (widths.find(({ name }) => name === key) ?? null);
    const width = fixed?.width ?? this.freeWidth();
    const cell = this.shown();
    const theme = cell?.theme ?? { surface: null, color: null };
    const reply = this.cases();

    return {
      key: JSON.stringify([cell?.id ?? null, key]),
      caseId: cell?.id ?? null,
      label: cell?.row ?? 'Seite',
      width,
      height: fixed?.height ?? null,
      theme,
      inputs: cell?.inputs ?? null,
      interaction: cell?.interaction ?? null,
      direction: {
        ...this.direction(),
        key: cell?.id ?? this.direction().key,
        themes: reply?.themeEntries ?? this.direction().themes,
      },
      notes: (reply?.notes ?? [])
        .filter((entry) => entry.id === cell?.id && samePartTheme(entry.theme, theme))
        .map(({ note }) => note),
    };
  });

  protected dragTo(width: number) {
    this.freeWidth.set(freeWidthOf(width));
  }

  protected noteCase(view: ReturnType<typeof this.preview>, note: DirectionNote) {
    if (view.caseId) this.save.emit({ ...note, caseId: view.caseId, theme: view.theme });
  }

  protected sketchKeyOf(pending: PendingUse) {
    return (this.cases()?.product ?? '') + '/' + pending.sketch;
  }
}
