import { TOOLTIP_IMPORTS } from '@ethlete/components';
import { Component, computed, ElementRef, inject, input, output, ViewEncapsulation } from '@angular/core';
import { injectSemanticColorTheme, ProvideColorDirective } from '@ethlete/core';

export type TreeRowStatus = 'in-progress' | 'ready' | 'checking';

export type TreeRow = {
  label: string;
  depth: number;
  kind: 'group' | 'part' | 'leaf';
  expanded?: boolean;
  selected?: boolean;
  inert?: boolean;
  warning?: boolean;
  warningTitle?: string;
  status?: TreeRowStatus;
  comments?: number;
  layer?: string;
  layerKey?: string;
  hint?: string;
};

const STATUS_TITLE: Partial<Record<TreeRowStatus, string>> = {
  'in-progress': 'Sketch in Arbeit',
  ready: 'Entwurf fertig',
  checking: 'prüft',
};

const openCommentsLabel = (count: number) => (count === 1 ? '1 offener Kommentar' : count + ' offene Kommentare');

const LAYER_ICON: Record<string, string> = {
  foundations: 'M2.5 12.5h11M4 9.5h8M5.5 6.5h5',
  elements: 'M8 3.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z',
  components: 'M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z',
  pages: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3',
};

const STATUS_CLASS: Record<TreeRowStatus, string> = {
  'in-progress': 'text-et-surface-text-muted',
  ready: 'text-et-tone-fill',
  checking: 'text-et-surface-text-muted',
};

const ROW_CLASS =
  'relative flex min-h-6 items-center py-px font-ui gap-space-1 rounded-control-sm pr-space-2 pl-[calc(var(--space-1)+var(--depth,0)*1.6rem)] text-ui-md outline-none cursor-default [transition:var(--transition-state)] active:bg-state-press focus-visible:shadow-[inset_0_0_0_1.5px_var(--focus-ring)]';

const SELECTED_CLASS =
  'bg-et-tone-fill/20 text-et-tone-text hover:bg-state-hover-selected hover:bg-[linear-gradient(color-mix(in_srgb,var(--et-tone-fill)_20%,transparent),color-mix(in_srgb,var(--et-tone-fill)_20%,transparent))] active:bg-[linear-gradient(color-mix(in_srgb,var(--et-tone-fill)_20%,transparent),color-mix(in_srgb,var(--et-tone-fill)_20%,transparent))]';

/** One row of the Studio tree: a lead chevron or dot, the label, and the end marks. Put it on the row element. */
@Component({
  selector: '[et-tree-row-item]',
  template: `
    @let row = item();
    <span [class]="'flex size-4 flex-none items-center justify-center ' + accentClass()">
      @if (row.kind === 'leaf') {
        <span
          [class]="'box-border size-1.5 rounded-full ' + (row.inert ? 'border-[1.5px] border-current' : 'bg-current')"
        ></span>
      } @else {
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path [attr.d]="row.expanded ? 'm4.5 6.5 3.5 3.5 3.5-3.5' : 'm6.5 4.5 3.5 3.5-3.5 3.5'" />
        </svg>
      }
    </span>
    <span
      [etTooltip]="row.hint ?? row.label"
      [anchor]="host.nativeElement"
      class="min-w-0 flex-1 wrap-break-word"
      placement="right"
    >
      @for (piece of labelPieces(); track $index) {
        <span class="inline-block max-w-full">{{ piece }}</span
        ><wbr />
      }
    </span>
    @if (row.layer) {
      @let layerIcon = row.layerKey ? LAYER_ICON[row.layerKey] : undefined;
      @if (layerIcon) {
        <span
          [class]="'flex flex-none ' + accentClass()"
          [attr.aria-label]="row.layer"
          [etTooltip]="row.layer"
          role="img"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path [attr.d]="layerIcon" />
          </svg>
        </span>
      } @else {
        <span [class]="'flex-none text-ui-xs ' + accentClass()">{{ row.layer }}</span>
      }
    }
    @if (row.warning) {
      <span
        [etProvideColor]="warningTheme()"
        [etTooltip]="row.warningTitle ?? null"
        class="flex flex-none text-et-tone-fill"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M8 2.5 14 13H2z" />
          <path d="M8 6.5v3" />
          <path d="M8 11.25v.01" />
        </svg>
      </span>
    }
    @if (row.status) {
      <span [class]="'flex flex-none ' + STATUS_CLASS[row.status]" [etTooltip]="STATUS_TITLE[row.status] ?? null">
        <svg
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          @if (row.status === 'checking') {
            <path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v2.5h-2.5" />
          } @else if (row.status === 'ready') {
            <path d="m3.5 8.5 3 3 6-7" />
          } @else {
            <path d="M10.5 3 13 5.5 6 12.5H3.5V10z" />
            <path d="m9 4.5 2.5 2.5" />
          }
        </svg>
      </span>
    }
    @if (row.comments) {
      <span
        [class]="'flex flex-none items-center gap-0.5 text-(length:--text-xs) ' + accentClass()"
        [etTooltip]="OPEN_COMMENTS_LABEL(row.comments)"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 4.5h10v6H7.5L5 12.5v-2H3z" />
        </svg>
      </span>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [ProvideColorDirective, TOOLTIP_IMPORTS],
  host: {
    '[class]': 'hostClass()',
    '[style.--depth]': 'item().depth',
    '[attr.data-kind]': 'item().kind',
    '[attr.data-selected]': 'item().selected ? "" : null',
    '[attr.aria-current]': 'item().selected ? "true" : null',
    '(click)': 'rowPress.emit()',
    '(keydown.enter)': 'rowPress.emit()',
    '(keydown.space)': 'rowPress.emit(); $event.preventDefault()',
  },
})
export class TreeRowItemComponent {
  protected host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected warningTheme = injectSemanticColorTheme('warning');

  public item = input.required<TreeRow>();

  public rowPress = output();

  protected readonly STATUS_TITLE = STATUS_TITLE;
  protected readonly STATUS_CLASS = STATUS_CLASS;
  protected readonly LAYER_ICON = LAYER_ICON;
  protected readonly OPEN_COMMENTS_LABEL = openCommentsLabel;

  protected accentClass = computed(() => (this.item().selected ? 'text-et-tone-text' : 'text-et-surface-text-muted'));

  protected labelPieces = computed(
    () =>
      this.item()
        .label.match(/[^/]*\/?/g)
        ?.filter(Boolean) ?? [],
  );

  protected hostClass = computed(() => {
    const { selected, kind } = this.item();

    if (selected) return `${ROW_CLASS} ${SELECTED_CLASS}`;

    return `${ROW_CLASS} hover:bg-state-hover ${kind === 'group' ? 'text-et-surface-text-muted' : 'text-et-surface-text'}`;
  });
}
