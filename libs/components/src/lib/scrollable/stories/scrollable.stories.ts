import { NgTemplateOutlet } from '@angular/common';
import { Component, ViewEncapsulation, signal } from '@angular/core';
import { applicationConfig, Meta, moduleMetadata, StoryObj } from '@storybook/angular';
import { provideScrollableConfig } from '../headless/scrollable-config';
import { ScrollableDirection, ScrollableItemSize } from '../headless/scrollable.types';
import { ScrollablePlaceholderComponent } from '../scrollable-placeholder.component';
import { BUTTON_IMPORTS } from '../../button';
import { defineOverlay } from '../../overlay/overlay-definition';
import { createOverlayOpener } from '../../overlay/overlay-opener';
import { OVERLAY_CONTENT_IMPORTS, provideOverlay } from '../../overlay/overlay.imports';
import { dialogOverlayStrategy } from '../../overlay/strategies';
import { SkeletonItemComponent } from '../../skeleton/skeleton-item.component';
import { SCROLLABLE_DRAG_IMPORTS, SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS } from '../scrollable.imports';
import { ScrollableStorybookComponent } from './components';

export default {
  title: 'Components/Layout/Scrollable',
  component: ScrollableStorybookComponent,
  decorators: [moduleMetadata({ imports: [ScrollableStorybookComponent] })],
  argTypes: {
    color: {
      control: { type: 'select' },
      options: [null, 'brand', 'danger', 'success', 'warning', 'neutral'],
    },
    stickyButtons: {
      control: { type: 'boolean' },
    },
    buttonSize: {
      control: { type: 'select' },
      options: ['xs', 'sm', 'md', 'lg', 'xl'],
    },
    direction: {
      control: { type: 'select' },
      options: ['horizontal', 'vertical'],
    },
    itemSize: {
      control: { type: 'select' },
      options: ['auto', 'same', 'half', 'third', 'quarter', 'full'],
    },
    scrollableRole: {
      control: { type: 'text' },
    },
    scrollableClass: {
      control: { type: 'text' },
    },
    scrollMode: {
      control: { type: 'select' },
      options: ['container', 'element'],
    },
    renderMasks: {
      control: { type: 'boolean' },
    },
    maskVariant: {
      control: { type: 'select' },
      options: ['gradient', 'border'],
    },
    renderNavigation: {
      control: { type: 'boolean' },
    },
    buttonPosition: {
      control: { type: 'select' },
      options: ['inside', 'inline', 'footer', 'corner'],
    },
    scrollOrigin: {
      control: { type: 'select' },
      options: ['auto', 'center', 'start', 'end'],
    },
    renderScrollbars: {
      control: { type: 'boolean' },
    },
    renderButtons: {
      control: { type: 'boolean' },
    },
    cursorDragScroll: {
      control: { type: 'boolean' },
    },
    snap: {
      control: { type: 'boolean' },
    },
    activeChild: {
      control: { type: 'boolean' },
    },
    snapOrigin: {
      control: { type: 'select' },
      options: ['auto', 'center', 'start', 'end'],
    },
    scrollMargin: {
      control: { type: 'number' },
    },
    darkenNonIntersectingItems: {
      control: { type: 'boolean' },
    },
    card: {
      control: { type: 'select' },
      options: ['none', 'class', 'image'],
    },
  },
  args: {
    color: null,
    stickyButtons: false,
    direction: 'horizontal',
    itemSize: 'auto',
    scrollableRole: undefined,
    scrollableClass: undefined,
    scrollOrigin: 'auto',
    renderMasks: true,
    maskVariant: 'gradient',
    renderScrollbars: false,
    renderButtons: true,
    cursorDragScroll: true,
    scrollMode: 'container',
    snap: false,
    snapOrigin: 'auto',
    activeChild: true,
    scrollMargin: 0,
    renderNavigation: false,
    buttonPosition: 'inside',
    buttonSize: 'xs',
    darkenNonIntersectingItems: false,
    card: 'none',
  },
} as Meta<ScrollableStorybookComponent>;

type Story = StoryObj<ScrollableStorybookComponent>;

export const Default: Story = {};

export const Vertical: Story = {
  args: { direction: 'vertical' },
};

export const WithNavigation: Story = {
  args: { renderNavigation: true },
};

export const WithSnap: Story = {
  args: { snap: true, scrollMode: 'element' },
};

export const FooterButtons: Story = {
  args: { buttonPosition: 'footer', renderNavigation: true },
};

export const CornerButtons: Story = {
  args: { buttonPosition: 'corner', itemSize: 'full' },
};

export const CornerButtonsSticky: Story = {
  args: { buttonPosition: 'corner', itemSize: 'full', stickyButtons: true },
};

export const InlineButtons: Story = {
  args: { buttonPosition: 'inline' },
};

export const InlineButtonsVertical: Story = {
  args: { buttonPosition: 'inline', direction: 'vertical' },
};

export const ProvidedButtons: Story = {
  decorators: [
    applicationConfig({
      providers: [
        provideScrollableConfig({
          buttons: { enabled: { md: true }, position: { xs: 'inline', lg: 'inside' } },
        }),
      ],
    }),
    moduleMetadata({ imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS] }),
  ],
  render: () => ({
    template: `
      <div data-testid="provided" class="w-full max-w-xl">
        <et-scrollable class="block">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
      </div>
    `,
  }),
};

export const ProvidedButtonColor: Story = {
  decorators: [
    applicationConfig({
      providers: [
        provideScrollableConfig({
          buttons: { enabled: true, color: 'success', variant: 'filled' },
        }),
      ],
    }),
    moduleMetadata({ imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS] }),
  ],
  render: () => ({
    template: `
      <div class="w-full max-w-xl flex flex-col gap-8">
        <et-scrollable data-testid="config-color" class="block">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable data-testid="input-color" color="danger" class="block">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable
          data-testid="tokens"
          class="block"
          style="--et-scrollable-buttons-offset: 1rem"
        >
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable
          data-testid="extent"
          class="block"
          style="--et-scrollable-buttons-offset: 1rem; --et-scrollable-buttons-extent: 30px"
        >
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable
          data-testid="short"
          class="block"
        >
          <div class="flex gap-2">
            @for (i of [1,2]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable
          data-testid="tokens-vertical"
          direction="vertical"
          class="block h-64"
        >
          <div class="flex flex-col gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
      </div>
    `,
  }),
};

export const TabBar: Story = {
  decorators: [
    applicationConfig({
      providers: [provideScrollableConfig({ buttons: { enabled: true, variant: 'filled' } })],
    }),
    moduleMetadata({ imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS] }),
  ],
  render: () => ({
    template: `
      <et-scrollable
        [renderMasks]="false"
        scrollableRole="tablist"
        class="bg-white/5"
        style="inline-size: min(100%, 320px)"
      >
        @for (label of ['Home', 'Schedule', 'Results', 'Standings']; track label) {
          <button type="button" role="tab" class="h-10 text-small" [style.inline-size.px]="$first ? 136 : 66">
            <span>{{ label }}</span>
          </button>
        }
      </et-scrollable>
    `,
  }),
};

@Component({
  selector: 'et-sb-scrollable-text-dialog',
  template: `
    <div etOverlayMain>
      <div et-overlay-body>
        <et-scrollable class="w-xs">
          @for (item of ITEMS; track item) {
            <div class="w-40 p-4">Result {{ item }}</div>
          }
        </et-scrollable>
      </div>
      <div etOverlayFooter>
        <button et-button etOverlayClose>Close</button>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SCROLLABLE_IMPORTS, BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
})
class ScrollableTextDialogComponent {
  protected readonly ITEMS = Array.from({ length: 12 }, (_, index) => index + 1);
}

const textDialog = defineOverlay({ component: ScrollableTextDialogComponent, strategies: dialogOverlayStrategy() });

@Component({
  selector: 'et-sb-scrollable-text-only',
  template: `
    <div class="flex w-md flex-col gap-4">
      <button (click)="hasLink.set(!hasLink())" et-button>Toggle link</button>
      <button (click)="dialog.open()" et-button>Open dialog</button>
      <et-scrollable>
        @for (item of ITEMS; track item) {
          <div class="w-40 p-4">Result {{ item }}</div>
        }
        @if (hasLink()) {
          <a href="#details">Details</a>
        }
      </et-scrollable>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SCROLLABLE_IMPORTS, BUTTON_IMPORTS],
})
class ScrollableTextOnlyStoryComponent {
  protected readonly ITEMS = Array.from({ length: 12 }, (_, index) => index + 1);
  protected hasLink = signal(false);
  protected dialog = createOverlayOpener(textDialog);
}

export const TextOnly: Story = {
  decorators: [
    applicationConfig({ providers: [provideOverlay()] }),
    moduleMetadata({ imports: [ScrollableTextOnlyStoryComponent] }),
  ],
  render: () => ({ template: `<et-sb-scrollable-text-only />` }),
};

export const EmptyInFlexRow: Story = {
  decorators: [
    applicationConfig({
      providers: [provideScrollableConfig({ buttons: { enabled: true } })],
    }),
    moduleMetadata({ imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS, SCROLLABLE_DRAG_IMPORTS] }),
  ],
  render: () => ({
    template: `
      <div style="display: flex; align-items: center; gap: 8px">
        <span style="flex: 1">Global series ranking</span>
        <et-scrollable etScrollableDrag></et-scrollable>
      </div>
    `,
  }),
};

export const ProvidedMaskSize: Story = {
  decorators: [
    applicationConfig({
      providers: [provideScrollableConfig({ buttons: { enabled: true, maskSize: '6rem' } })],
    }),
    moduleMetadata({ imports: [SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS] }),
  ],
  render: () => ({
    template: `
      <div class="w-full max-w-xl flex flex-col gap-8">
        <et-scrollable data-testid="mask-config" class="block">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable data-testid="mask-var" class="block" style="--et-scrollable-mask-size: 2rem">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
        <et-scrollable data-testid="mask-legacy" class="block" style="--mask-size: 3rem">
          <div class="flex gap-2">
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
      </div>
    `,
  }),
};

export const StickyChild: Story = {
  decorators: [moduleMetadata({ imports: [SCROLLABLE_IMPORTS] })],
  render: () => ({
    template: `
      <div class="w-full max-w-xl">
        <et-scrollable data-testid="sticky" class="block" style="--et-scrollable-mask-inset-start: 6rem">
          <div class="flex gap-2">
            <div data-testid="sticky-child" style="background:#00f" class="sticky left-0 z-10 shrink-0 w-24 h-16 flex items-center justify-center">Sticky</div>
            @for (i of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]; track i) {
              <div class="shrink-0 w-32 h-16 bg-gray-200 flex items-center justify-center">{{ i }}</div>
            }
          </div>
        </et-scrollable>
      </div>
    `,
  }),
};

export const StickyButtons: Story = {
  args: { stickyButtons: true },
};

export const LargeButtons: Story = {
  args: { buttonSize: 'lg' },
};

export const DarkenNonIntersecting: Story = {
  args: { darkenNonIntersectingItems: true },
};

export const BorderMask: Story = {
  args: { maskVariant: 'border' },
};

export const MaskAtRest: Story = {
  decorators: [moduleMetadata({ imports: [SCROLLABLE_IMPORTS] })],
  render: () => ({
    template: `
      <div class="flex flex-col gap-8">
        <et-scrollable data-testid="mask-at-rest" class="block w-[400px]">
          @for (i of [1,2,3,4,5,6]; track i) {
            <div
              class="h-10 flex items-center justify-center rounded-full"
              style="inline-size: 120px; margin-inline-end: 20px; background: #7a8ba0"
            >
              Stage {{ i }}
            </div>
          }
        </et-scrollable>
        <et-scrollable data-testid="mask-end-off" class="block w-[400px]" style="--et-scrollable-mask-end-size: 0px">
          @for (i of [1,2,3,4,5,6]; track i) {
            <div
              class="h-10 flex items-center justify-center rounded-full"
              style="inline-size: 120px; margin-inline-end: 20px; background: #7a8ba0"
            >
              Stage {{ i }}
            </div>
          }
        </et-scrollable>
      </div>
    `,
  }),
};

export const OnClassBackgroundCard: Story = {
  args: { card: 'class' },
};

export const OnImageBackgroundCard: Story = {
  args: { card: 'image', renderScrollbars: true },
};

export const Rtl: Story = {
  args: { renderMasks: true, renderNavigation: true },
  beforeEach: () => {
    document.documentElement.dir = 'rtl';
    return () => document.documentElement.removeAttribute('dir');
  },
};

export const SkeletonPlaceholder: StoryObj<{
  compare: boolean;
  showPlaceholder: boolean;
  direction: ScrollableDirection;
  itemSize: ScrollableItemSize;
  rtl: boolean;
}> = {
  decorators: [
    moduleMetadata({
      imports: [SCROLLABLE_IMPORTS, ScrollablePlaceholderComponent, SkeletonItemComponent, NgTemplateOutlet],
    }),
  ],
  args: { compare: true, direction: 'horizontal', itemSize: 'third', rtl: false, showPlaceholder: true },
  render: ({ compare, direction, itemSize, rtl, showPlaceholder }) => ({
    props: { compare, direction, itemSize, rtl, showPlaceholder, tiles: [1, 2, 3, 4, 5] },
    template: `
      <div class="grid w-fit auto-cols-max grid-flow-col gap-8" [attr.dir]="rtl ? 'rtl' : 'ltr'">
        @if (showPlaceholder) {
        <section>
          <h2 class="mb-3">Static placeholder</h2>
          <et-scrollable-placeholder
            class="w-[360px] h-[120px]"
            [direction]="direction"
            [itemSize]="itemSize"
            [style.--item-gap.px]="12"
          >
            <ng-container *ngTemplateOutlet="tilesTemplate" />
          </et-scrollable-placeholder>
        </section>
        }

        @if (compare) {
          <section>
            <h2 class="mb-3">Live scrollable</h2>
            <et-scrollable
              class="w-[360px] h-[120px]"
              scrollableClass="gap-[12px]"
              [direction]="direction"
              [itemSize]="itemSize"
            >
              <ng-container *ngTemplateOutlet="tilesTemplate" />
            </et-scrollable>
          </section>
        }
      </div>

      <ng-template #tilesTemplate>
        @for (tile of tiles; track tile) {
          <et-skeleton-item
            shape="rect"
            [attr.data-tile]="tile"
            [style.inline-size.px]="itemSize === 'auto' && direction === 'horizontal' ? 100 : null"
            [style.block-size.px]="direction === 'horizontal' ? 120 : itemSize === 'auto' ? 42 : null"
            [style.border-radius.px]="8"
          />
        }
      </ng-template>
    `,
  }),
};
