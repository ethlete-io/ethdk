import { Component, ViewEncapsulation, inject, input, viewChild } from '@angular/core';
import { ProvideColorDirective, ProvideSurfaceDirective } from '@ethlete/core';
import { ScrollableButtonsDirective } from '../../scrollable/headless/scrollable-buttons.directive';
import { ScrollableDirective } from '../../scrollable/headless/scrollable.directive';
import { SCROLLABLE_IMPORTS } from '../../scrollable/scrollable.imports';
import { TabBarDirective } from '../headless/tab-bar.directive';
import { mountTabBarStyles } from '../tab-bar-styles.component';
import { mountTabScaleStyles } from '../tab-scale-styles.component';
import { TAB_SIZES, TabSize } from '../tab-sizes';
import { NavTabsDirective } from './headless/nav-tabs.directive';

/**
 * Displays projected route links in a scrollable tab bar and tracks the active route. Place a
 * router outlet where the routed page should render.
 */
@Component({
  selector: 'et-nav-tabs',
  template: `
    <et-scrollable
      [direction]="tabBar.orientation()"
      [itemSize]="tabBar.fit() === 'fill' ? 'same' : 'auto'"
      [etScrollableButtons]="tabBar.scrollableButtonsConfig()"
      [renderMasks]="tabBar.renderMasks()"
      class="et-nav-tabs__scrollable"
      role="presentation"
      scrollMode="element"
      scrollOrigin="center"
      scrollableClass="et-nav-tabs__container"
      scrollableRole="presentation"
    >
      <ng-content />
    </et-scrollable>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [SCROLLABLE_IMPORTS, ScrollableButtonsDirective],
  hostDirectives: [
    {
      directive: ProvideSurfaceDirective,
      inputs: ['etProvideSurface:surface'],
    },
    {
      directive: ProvideColorDirective,
      inputs: ['etProvideColor:color'],
    },
    {
      directive: TabBarDirective,
      inputs: [
        'orientation',
        'fit',
        'align',
        'divider',
        'variant',
        'underlineWidth',
        'scrollableButtons',
        'renderMasks',
      ],
    },
    NavTabsDirective,
  ],
  host: {
    class: 'et-nav-tabs et-tab-scale',
    '[attr.data-orientation]': 'tabBar.orientation()',
    '[attr.data-size]': 'size()',
    '[attr.data-fit]': 'tabBar.fit()',
    '[attr.data-align]': 'tabBar.align()',
    '[attr.data-divider]': 'tabBar.divider()',
    '[attr.data-variant]': 'tabBar.variant()',
  },
  styles: `
    @layer components.sdk {
      @property --et-nav-tabs-gap {
        syntax: '<length>';
        inherits: true;
        initial-value: 0px;
      }

      @property --et-nav-tabs-underline-size {
        syntax: '<length>';
        inherits: true;
        initial-value: 2px;
      }

      @property --et-nav-tabs-underline-radius {
        syntax: '<length>';
        inherits: true;
        initial-value: 1px;
      }

      .et-nav-tabs {
        display: block;
        min-inline-size: 0;

        --et-nav-tabs-underline-size: var(--et-tab-underline-size);
        --et-nav-tabs-underline-radius: var(--et-tab-underline-radius);
        --et-nav-tabs-font-size: var(--et-tab-font-size);
        --et-tab-bar-underline-size: var(--et-nav-tabs-underline-size);
        --et-tab-bar-underline-radius: var(--et-nav-tabs-underline-radius);

        &:where([data-variant='primary'][data-size='sm']),
        &:where([data-variant='primary'][data-size='md']) {
          --et-nav-tabs-underline-size: 3px;
        }

        &:where([data-variant='primary'][data-size='lg']) {
          --et-nav-tabs-underline-size: 4px;
        }
      }

      .et-nav-tabs__scrollable {
        min-inline-size: 0;
      }

      .et-nav-tabs__container {
        position: relative;
        gap: var(--et-nav-tabs-gap);

        [data-orientation='vertical'] & {
          justify-items: start;
        }

        [data-orientation='vertical'][data-fit='fill'] & {
          justify-items: stretch;
        }
      }
    }
  `,
})
export class NavTabsComponent {
  protected tabBar = inject(TabBarDirective);

  private navTabs = inject(NavTabsDirective);
  public size = input<TabSize>(TAB_SIZES.MD);

  private scrollable = viewChild(ScrollableDirective);

  constructor() {
    this.navTabs.connectScrollable(this.scrollable);
    mountTabScaleStyles();
    mountTabBarStyles();
  }
}
