import {
  Component,
  computed,
  contentChild,
  Directive,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  TemplateRef,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { BUTTON_IMPORTS, ICON_IMPORTS, IconDefinition, provideIcons } from '@ethlete/components';
import { DragHandleDirective, signalHostElementDimensions } from '@ethlete/core';
import {
  movedBorder,
  SECTION_HEAD,
  SECTION_MIN,
  SECTION_STEP,
  SectionHeights,
  sectionHeightsOf,
  SectionView,
  stackMinHeightOf,
} from './section-stack';

const FOLD_ICON: IconDefinition = {
  name: 'studio-section-fold',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6" /></svg>`,
};

export type StackEntry = { id: string; name: string };

/** What a section holds; the context is its entry. */
@Directive({ selector: '[etSectionBody]' })
export class SectionBodyDirective {
  public template = inject<TemplateRef<{ $implicit: StackEntry }>>(TemplateRef);
}

/** What stands at the end of a section's head; the context is its entry. */
@Directive({ selector: '[etSectionActions]' })
export class SectionActionsDirective {
  public template = inject<TemplateRef<{ $implicit: StackEntry }>>(TemplateRef);
}

/** Reports the height of its element whenever it changes. */
@Directive({ selector: '[etContentHeight]' })
export class ContentHeightDirective {
  public etContentHeight = output<number>();

  private dimensions = signalHostElementDimensions();

  constructor() {
    effect(() => {
      const height = this.dimensions().offset?.height;
      if (height !== undefined) untracked(() => this.etContentHeight.emit(height));
    });
  }
}

/** Sections on top of each other that fold, scroll on their own and are resized at the border between two open ones. */
@Component({
  selector: 'et-section-stack',
  template: `
    @for (section of sections(); track section.id; let first = $first) {
      <div
        [style.height.px]="heights()[section.id]"
        [class.border-t]="!first"
        [attr.data-section-stack]="section.id"
        class="relative flex shrink-0 flex-col border-et-surface-border"
      >
        @if (borders()[section.id]; as border) {
          <span
            [attr.aria-label]="'Höhe von ' + border.name"
            [attr.aria-valuenow]="border.now"
            [attr.aria-valuemax]="border.max"
            [attr.aria-valuemin]="border.min"
            [commitThreshold]="1"
            (dragStarted)="dragFrom.set(heights())"
            (dragMoved)="move(section.id, $event.totalDy)"
            (dragEnded)="keep()"
            (dragCancelled)="cancel()"
            (keydown)="handleKey($event, section.id)"
            class="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize touch-none outline-none hover:bg-et-surface-border focus-visible:bg-et-tone-brand-fill"
            etDragHandle
            role="separator"
            aria-orientation="horizontal"
            tabindex="0"
          ></span>
        }
        <div [style.height.px]="HEAD" class="flex shrink-0 items-center gap-1 px-1">
          <button
            [attr.aria-expanded]="!views()[section.id]?.folded"
            (click)="fold(section.id)"
            class="min-w-0 flex-1 justify-start"
            et-button
            type="button"
            size="xs"
            variant="transparent"
            color="surface"
          >
            <span class="flex min-w-0 items-center gap-1">
              <i
                [class.rotate-90]="!views()[section.id]?.folded"
                class="block size-3.5 shrink-0"
                etIcon="studio-section-fold"
              ></i>
              <span class="truncate">{{ section.name }}</span>
            </span>
          </button>
          @if (actions(); as slot) {
            <ng-container [ngTemplateOutlet]="slot.template" [ngTemplateOutletContext]="{ $implicit: section }" />
          }
        </div>
        @if (!views()[section.id]?.folded) {
          <div class="min-h-0 flex-1 overflow-y-auto" data-section-body>
            <div (etContentHeight)="measure(section.id, $event)" class="px-2 pb-1">
              <ng-container [ngTemplateOutlet]="body().template" [ngTemplateOutletContext]="{ $implicit: section }" />
            </div>
          </div>
        }
      </div>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [NgTemplateOutlet, BUTTON_IMPORTS, ICON_IMPORTS, DragHandleDirective, ContentHeightDirective],
  providers: [provideIcons(FOLD_ICON)],
  host: { class: 'flex flex-1 flex-col', '[style.min-height.px]': 'minHeight()' },
})
export class SectionStackComponent {
  public sections = input.required<readonly StackEntry[]>();
  public views = input<Record<string, SectionView>>({});
  public viewsChange = output<Record<string, SectionView>>();

  protected body = contentChild.required(SectionBodyDirective);
  protected actions = contentChild(SectionActionsDirective);

  private dimensions = signalHostElementDimensions();
  protected readonly HEAD = SECTION_HEAD;
  protected minHeight = computed(() => stackMinHeightOf(this.sections().length));
  private contents = signal<Record<string, number>>({});
  private ids = computed(() =>
    this.sections()
      .map(({ id }) => id)
      .join(),
  );
  protected dragFrom = linkedSignal<string, SectionHeights | null>({ source: this.ids, computation: () => null });
  private dragged = linkedSignal<string, SectionHeights | null>({ source: this.ids, computation: () => null });
  private stack = computed(() =>
    this.sections().map(({ id, name }) => ({
      id,
      name,
      content: this.contents()[id] ?? 0,
      height: this.views()[id]?.height,
      folded: this.views()[id]?.folded,
    })),
  );
  protected heights = computed(
    () => this.dragged() ?? sectionHeightsOf(this.stack(), this.dimensions().client?.height ?? 0),
  );
  protected borders = computed(() => {
    const open = this.stack().filter(({ folded }) => !folded);
    const heights = this.heights();

    return Object.fromEntries(
      open.slice(1).flatMap(({ id }, index) => {
        const above = open[index];
        if (!above) return [];
        const now = heights[above.id] ?? 0;
        const free = open.slice(index + 1).reduce((sum, below) => sum + (heights[below.id] ?? 0) - SECTION_MIN, 0);

        return [
          [
            id,
            {
              name: above.name,
              now: Math.round(now),
              min: Math.min(SECTION_MIN, Math.round(now)),
              max: Math.round(now + Math.max(0, free)),
            },
          ],
        ];
      }),
    );
  });

  protected measure(id: string, height: number) {
    this.contents.update((contents) => (contents[id] === height ? contents : { ...contents, [id]: height }));
  }

  protected fold(id: string) {
    const view = this.views()[id];
    this.viewsChange.emit({ ...this.views(), [id]: { ...view, folded: !view?.folded } });
  }

  protected move(below: string, by: number) {
    const heights = this.dragFrom();
    if (heights) this.dragged.set(movedBorder(this.stack(), { heights, below, by }));
  }

  protected keep() {
    const dragged = this.dragged();
    this.cancel();
    if (dragged) this.resize(dragged);
  }

  protected cancel() {
    this.dragged.set(null);
    this.dragFrom.set(null);
  }

  protected handleKey(event: KeyboardEvent, below: string) {
    const by = { ArrowUp: -SECTION_STEP, ArrowDown: SECTION_STEP, Home: -Infinity, End: Infinity }[event.key];
    if (by === undefined) return;

    event.preventDefault();
    event.stopPropagation();
    const total = Object.values(this.heights()).reduce((sum, height) => sum + height, 0);
    this.resize(
      movedBorder(this.stack(), { heights: this.heights(), below, by: Math.max(-total, Math.min(total, by)) }),
    );
  }

  private resize(heights: SectionHeights) {
    const open = this.stack().filter(({ folded }) => !folded);
    this.viewsChange.emit({
      ...this.views(),
      ...Object.fromEntries(open.map(({ id }) => [id, { ...this.views()[id], height: heights[id] }])),
    });
  }
}
