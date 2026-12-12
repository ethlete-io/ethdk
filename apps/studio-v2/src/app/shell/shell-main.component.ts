import { Component, computed, input, output, signal, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS, TOOLTIP_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { railLetters } from './rail-letters';

const SIDE_WIDTH = 248;

const PRODUCT_MARK =
  "before:absolute before:top-2.5 before:left-0 before:h-5 before:w-0.75 before:rounded-r-[3px] before:bg-text before:content-['']";

const HOVER_PRESS_RAISED =
  'hover:bg-linear-to-b hover:from-state-hover hover:to-state-hover active:bg-linear-to-b active:from-state-press active:to-state-press';

/** The Studio frame: a rail with the logo and the products, a floating side panel and the dotted canvas. */
@Component({
  selector: 'et-shell-main',
  template: `
    <div
      [style.--st-side-width.px]="SIDE_WIDTH"
      class="relative grid size-full grid-cols-[64px_1fr] grid-rows-[minmax(0,1fr)] overflow-hidden bg-et-surface-background font-ui text-ui-md text-et-surface-text"
    >
      <div
        class="flex flex-col items-center gap-space-1 border-r border-et-surface-border bg-et-surface-background py-space-3"
      >
        <div class="relative flex min-h-10 w-full justify-center">
          <ng-content select="[shellMainStudio]" />
        </div>
        <div class="flex-1"></div>
        <div class="my-space-2 h-px w-6 bg-et-surface-border"></div>
        @for (name of products(); track name; let index = $index) {
          @let active = name === product();
          <div [class]="active ? PRODUCT_MARK : ''" class="relative flex w-full justify-center">
            <button
              [class]="productClass(active)"
              [attr.aria-label]="name"
              [attr.aria-current]="active ? 'true' : null"
              [etTooltip]="name"
              (click)="productChange.emit(name)"
              class="flex items-center justify-center border-0 p-0 font-ui-strong text-ui-sm outline-none [transition:var(--transition-state)] focus-visible:shadow-[inset_0_0_0_1.5px_var(--focus-ring)]"
              placement="right"
              etAutoSurface
              et-button
              type="button"
              variant="transparent"
              color="surface"
              size="sm"
            >
              {{ railLabels()[index] }}
            </button>
          </div>
        }
        <ng-content select="[shellMainRailEnd]" />
      </div>

      <div class="relative min-w-0">
        <main
          [class]="
            panelOpen()
              ? '[--st-shell-inset-left:calc(var(--st-side-width)+var(--space-3))]'
              : '[--st-shell-inset-left:calc(var(--control-sm)+var(--space-3))]'
          "
          class="absolute inset-0 isolate min-w-0 overflow-hidden bg-et-surface-background bg-[radial-gradient(circle,var(--et-surface-border)_1px,transparent_1.2px)] bg-size-[16px_16px] bg-position-[8px_8px]"
        >
          <ng-content />
        </main>
        @if (panelOpen()) {
          <aside
            class="absolute top-space-3 bottom-space-3 left-space-3 z-1 flex w-(--st-side-width) min-h-0 flex-col overflow-hidden rounded-control-lg bg-et-surface-background shadow-[inset_0_0_0_1px_var(--et-surface-border),0_12px_32px_var(--surface-shadow)] will-change-transform"
          >
            <header
              class="box-border flex h-12 items-center justify-between gap-space-1 border-b border-et-surface-border px-space-2"
            >
              <span class="flex min-w-0 items-center gap-space-1 px-space-1">
                <span class="truncate font-ui-strong text-ui-md text-et-surface-text">{{ product() }}</span>
                @if (base() !== undefined) {
                  <span
                    class="shrink-0 rounded-control-sm border border-et-surface-border px-space-1 text-ui-xs text-et-surface-text-muted"
                    data-product-base
                  >
                    {{ base() === 'sdk' ? 'Base: Ethlete SDK' : 'Keine Base' }}
                  </span>
                }
              </span>
              <button
                (click)="panelOpen.set(false)"
                class="size-control-sm items-center p-0"
                etTooltip="Seitenleiste ausblenden"
                et-button
                type="button"
                variant="transparent"
                color="surface"
                size="sm"
                aria-label="Seitenleiste ausblenden"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2.5" y="3" width="11" height="10" rx="1.75" />
                  <path d="M6.5 3v10" />
                </svg>
              </button>
            </header>
            <div class="min-h-0 flex-1 overflow-y-auto p-space-2">
              <ng-content select="[shellMainSide]" />
            </div>
          </aside>
        } @else {
          <button
            (click)="panelOpen.set(true)"
            class="absolute top-space-3 left-space-3 z-1 size-control-sm items-center p-0"
            etTooltip="Seitenleiste einblenden"
            et-button
            type="button"
            variant="transparent"
            color="surface"
            size="sm"
            aria-label="Seitenleiste einblenden"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="2.5" y="3" width="11" height="10" rx="1.75" />
              <path d="M6.5 3v10" />
            </svg>
          </button>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, TOOLTIP_IMPORTS, AutoSurfaceDirective],
  host: { class: 'block size-full' },
})
export class ShellMainComponent {
  public product = input('');
  public products = input<string[]>([]);
  public base = input<'sdk' | null | undefined>(undefined);

  public productChange = output<string>();

  protected readonly SIDE_WIDTH = SIDE_WIDTH;
  protected readonly PRODUCT_MARK = PRODUCT_MARK;
  protected panelOpen = signal(true);
  protected railLabels = computed(() => railLetters(this.products()));

  protected productClass(active: boolean) {
    return `my-0.5 size-9 rounded-control-md bg-et-surface-background ${active ? 'text-et-surface-text shadow-[inset_0_0_0_1px_var(--et-surface-border)]' : 'text-et-surface-text-muted'} ${HOVER_PRESS_RAISED}`;
  }
}
