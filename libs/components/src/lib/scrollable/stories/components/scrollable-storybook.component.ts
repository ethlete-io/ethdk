import { Component, ViewEncapsulation, input, signal, viewChild } from '@angular/core';
import { BUTTON_IMPORTS, ButtonSize } from '../../../button';
import {
  ScrollableButtonPosition,
  ScrollableDirection,
  ScrollableItemSize,
  ScrollableMaskVariant,
  ScrollableScrollMode,
  ScrollableScrollOrigin,
} from '../../headless';
import { ScrollableActiveChildDirective } from '../../headless/scrollable-active-child.directive';
import { ScrollableComponent } from '../../scrollable.component';
import {
  SCROLLABLE_DARKEN_IMPORTS,
  SCROLLABLE_DRAG_IMPORTS,
  SCROLLABLE_IMPORTS,
  SCROLLABLE_NAVIGATION_IMPORTS,
} from '../../scrollable.imports';
import { SCROLLABLE_ITEMS } from './scrollable-storybook.data';

@Component({
  selector: 'et-sb-scrollable',
  template: `
    <div class="flex flex-col gap-6">
      <div class="flex gap-3">
        <button (click)="makeScrollable.set(!makeScrollable())" variant="outline" size="sm" et-button type="button">
          {{ makeScrollable() ? 'Reduce items' : 'Show all items' }}
        </button>
        <button (click)="scrollToIndex(4)" variant="outline" size="sm" et-button type="button">
          Scroll to index 4
        </button>
      </div>

      <div [attr.data-card]="card()" class="et-sb-scrollable-card">
        <et-scrollable
          [etScrollableButtons]="{
            position: buttonPosition(),
            sticky: stickyButtons(),
            size: buttonSize(),
            enabled: renderButtons(),
          }"
          [etScrollableNavigation]="{ enabled: renderNavigation() }"
          [etScrollableDarken]="darkenNonIntersectingItems()"
          [etScrollableDrag]="cursorDragScroll()"
          [etScrollableSnap]="snap()"
          [snapOrigin]="snapOrigin()"
          [itemSize]="itemSize()"
          [direction]="direction()"
          [color]="color()"
          [scrollableRole]="scrollableRole() ?? null"
          [scrollableClass]="scrollableClass()"
          [renderMasks]="renderMasks()"
          [maskVariant]="maskVariant()"
          [renderScrollbars]="renderScrollbars()"
          [scrollMode]="scrollMode()"
          [scrollMargin]="scrollMargin()"
          [scrollOrigin]="scrollOrigin()"
        >
          @for (item of ITEMS; track item.index) {
            @if (item.index < 2 || makeScrollable()) {
              <button
                [etScrollableActiveChild]="activeChild() && item.active"
                [style.background-color]="item.color"
                (click)="doClick(item.index)"
                class="et-sb-scrollable-item"
              >
                {{ item.label }}
              </button>
            }
          }
        </et-scrollable>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    SCROLLABLE_IMPORTS,
    SCROLLABLE_NAVIGATION_IMPORTS,
    SCROLLABLE_DRAG_IMPORTS,
    SCROLLABLE_DARKEN_IMPORTS,
    ScrollableActiveChildDirective,
    BUTTON_IMPORTS,
  ],
  styles: `
    .et-sb-scrollable-item {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 200px;
      min-height: 80px;
      height: 100%;
      border: none;
      border-radius: 12px;
      font-size: 1.125rem;
      font-weight: 600;
      color: #fff;
      cursor: pointer;
      transition:
        transform 150ms ease,
        opacity 200ms ease;
    }

    .et-sb-scrollable-item:hover {
      transform: scale(1.02);
    }

    .et-sb-scrollable-item:active {
      transform: scale(0.98);
    }

    .et-sb-scrollable-card[data-card='class'],
    .et-sb-scrollable-card[data-card='image'] {
      padding: 24px;
      border-radius: 16px;
    }

    .et-sb-scrollable-card[data-card='class'] {
      background-color: #19222d;
    }

    .et-sb-scrollable-card[data-card='image'] {
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Crect width='8' height='8' fill='%23402060'/%3E%3C/svg%3E");
    }

    .et-scrollable {
      &[direction='vertical'] {
        width: min(80vw, 400px);

        .et-scrollable-container {
          height: 258px;
        }
      }
    }

    .et-scrollable-container {
      height: 128px;
      gap: 12px;
      padding-block: 4px;
      margin-block: -4px;
    }

    .et-scrollable.et-scrollable--sticky-buttons .et-scrollable-container,
    .et-scrollable.et-scrollable--sticky-corner-buttons .et-scrollable-container {
      height: 808px;
    }
  `,
})
export class ScrollableStorybookComponent {
  public color = input<string | null>(null);
  public itemSize = input<ScrollableItemSize>('auto');
  public direction = input<ScrollableDirection>('horizontal');
  public scrollableRole = input<string>();
  public scrollableClass = input<string | null>(null);
  public renderMasks = input(true);
  public maskVariant = input<ScrollableMaskVariant>('gradient');
  public renderButtons = input(true);
  public renderScrollbars = input(false);
  public stickyButtons = input(false);
  public cursorDragScroll = input(true);
  public snap = input(false);
  public activeChild = input(true);
  public snapOrigin = input<ScrollableScrollOrigin>('auto');
  public renderNavigation = input(false);
  public buttonPosition = input<ScrollableButtonPosition>('inside');
  public buttonSize = input<ButtonSize>('xs');
  public scrollOrigin = input<ScrollableScrollOrigin>('auto');
  public scrollMode = input<ScrollableScrollMode>('container');
  public scrollMargin = input(0);
  public darkenNonIntersectingItems = input(false);
  public card = input<'none' | 'class' | 'image'>('none');

  public scrollable = viewChild.required(ScrollableComponent);
  public makeScrollable = signal(true);
  public readonly ITEMS = SCROLLABLE_ITEMS;

  public scrollToIndex(index: number) {
    this.scrollable().scrollableDir.scrollToElementByIndex({ index });
  }

  // eslint-disable-next-line ethlete/no-trivial-wrapper-method
  public doClick(item: number) {
    alert(item);
  }
}
