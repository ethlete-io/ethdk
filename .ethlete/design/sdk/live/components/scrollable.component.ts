import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  numberAttribute,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  SCROLLABLE_DARKEN_IMPORTS,
  SCROLLABLE_IMPORTS,
  SCROLLABLE_NAVIGATION_IMPORTS,
  ScrollableComponent,
  type ScrollableItemSize,
} from '@ethlete/components';

type Position = 'start' | 'middle' | 'end';

const ITEM = { horizontal: 200, vertical: 80 };
const GAP = 12;

@Component({
  selector: 'et-live-scrollable',
  template: `
    <div [class.scrollable-frame--sized]="!!itemSize()" class="scrollable-frame">
      <et-scrollable
        [etScrollableButtons]="{ position: buttonPosition(), enabled: buttons() !== 'none' }"
        [etScrollableNavigation]="{ enabled: navigation() }"
        [etScrollableDarken]="darken()"
        [direction]="direction()"
        [maskVariant]="maskVariant()"
        [color]="color()"
        [itemSize]="itemSize() ?? 'auto'"
      >
        @for (index of indexes(); track index) {
          <button
            [attr.data-et-force]="focusItem() === index ? 'focus-visible' : null"
            class="scrollable-item"
            type="button"
          >
            Item {{ index }}
          </button>
        }
      </et-scrollable>
    </div>
  `,
  styles: `
    .scrollable-frame {
      padding: 2.4rem;
      background: var(--et-surface-background);
      color: var(--et-surface-text);
      font-size: 1.4rem;

      .et-scrollable[direction='vertical'] {
        inline-size: 400px;

        .et-scrollable-container {
          block-size: 258px;
        }
      }

      .et-scrollable-container {
        block-size: 128px;
        gap: 12px;
        padding-block: 4px;
        margin-block: -4px;
      }

      .scrollable-item {
        display: flex;
        align-items: center;
        justify-content: center;
        min-inline-size: 200px;
        min-block-size: 80px;
        block-size: 100%;
        border: none;
        border-radius: 12px;
        font-size: 1.8rem;
        font-weight: 600;
        background: color-mix(in srgb, var(--et-surface-text) 14%, transparent);
        color: var(--et-surface-text);
      }
    }

    .scrollable-frame--sized .scrollable-item {
      min-inline-size: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS, SCROLLABLE_DARKEN_IMPORTS],
})
export default class LiveScrollable {
  public direction = input<'horizontal' | 'vertical'>('horizontal');
  public position = input<Position>('start');
  public items = input(8, { transform: numberAttribute });
  public maskVariant = input<'gradient' | 'border'>('gradient');
  public buttons = input<'inside' | 'footer' | 'none'>('inside');
  public navigation = input(false, { transform: booleanAttribute });
  public darken = input(false, { transform: booleanAttribute });
  public color = input<string | undefined>(undefined);
  public endButton = input<string | null>(null);
  public focusItem = input<number | null>(null);
  public itemSize = input<ScrollableItemSize | null>(null);

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected indexes = computed(() => Array.from({ length: this.items() }, (_, index) => index));
  protected buttonPosition = computed(() => (this.buttons() === 'footer' ? 'footer' : 'inside'));

  private scrollable = viewChild.required(ScrollableComponent);
  private placed = false;

  constructor() {
    afterRenderEffect(() => {
      const scrollable = this.scrollable().scrollableDir;
      if (!scrollable.canScroll()) return;

      scrollable.activeChrome();
      const endButton = this.host.querySelector<HTMLElement>('.et-scrollable-button--end');
      if (endButton && this.endButton()) endButton.setAttribute('data-et-force', this.endButton() ?? '');
      const container = scrollable.scrollContainerRef()?.nativeElement;
      if (this.placed || !container) return;

      this.placed = true;
      if (this.position() === 'start') return;
      const vertical = this.direction() === 'vertical';
      const max = vertical
        ? container.scrollHeight - container.clientHeight
        : container.scrollWidth - container.clientWidth;
      const size = ITEM[this.direction()];
      const viewport = vertical ? container.clientHeight : container.clientWidth;
      const offset =
        this.position() === 'end' ? max : Math.min(max, 3 * (size + GAP) - Math.round((viewport - size) / 2));
      container.scrollTo({ [vertical ? 'top' : 'left']: offset, behavior: 'instant' });
    });
  }
}
