import { Component, ViewEncapsulation, input } from '@angular/core';
import { Meta, StoryObj, applicationConfig } from '@storybook/angular';
import { BUTTON_IMPORTS } from '../../button';
import { SCROLLABLE_IMPORTS } from '../../scrollable';
import { defineOverlay } from '../overlay-definition';
import { createOverlayOpener } from '../overlay-opener';
import { OVERLAY_CONTENT_IMPORTS, provideOverlay } from '../overlay.imports';
import { rightSheetOverlayStrategy } from '../strategies';

@Component({
  selector: 'et-sb-page-scrollers-sheet',
  template: `
    <div class="sb-ps-sheet">
      <button class="sb-ps-close" et-button etOverlayClose>Close</button>
      @for (row of rows; track row) {
        <p>Match detail row {{ row }}</p>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
})
class PageScrollersSheetComponent {
  protected rows = Array.from({ length: 12 }, (_, index) => index + 1);
}

const sideSheet = defineOverlay({
  component: PageScrollersSheetComponent,
  strategies: rightSheetOverlayStrategy(),
});

@Component({
  selector: 'et-sb-page-scrollers',
  template: `
    <main class="sb-ps-page">
      <h2>Page with horizontal scrollers</h2>
      @for (section of SECTIONS; track section) {
        <section class="sb-ps-card">
          <h3>Competition {{ section }}</h3>
          <button (click)="sheet.open()" class="sb-ps-open" et-button>Open side sheet</button>
          <et-scrollable [renderMasks]="masks()">
            <ul class="sb-ps-rail">
              @for (group of GROUPS; track group) {
                <li class="sb-ps-group">
                  <div [etScrollableMaskHole]="maskHole()" class="sb-ps-date">Day {{ group }}</div>
                  <div class="sb-ps-matches">
                    @for (match of MATCHES; track match) {
                      <div class="sb-ps-match">
                        <span>Team {{ section }}{{ group }}{{ match }}A</span>
                        <span>Team {{ section }}{{ group }}{{ match }}B</span>
                      </div>
                    }
                  </div>
                </li>
              }
            </ul>
          </et-scrollable>
        </section>
      }
    </main>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, SCROLLABLE_IMPORTS],
  styles: `
    .sb-ps-page {
      display: grid;
      gap: 16px;
      padding: 16px;
    }

    .sb-ps-card {
      display: grid;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: #1c2130;
      color: #fff;
    }

    .sb-ps-open {
      justify-self: start;
    }

    .sb-ps-rail {
      display: flex;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .sb-ps-group {
      display: grid;
      gap: 4px;
    }

    .sb-ps-date {
      position: sticky;
      left: 0;
      z-index: 1;
      display: inline-flex;
      justify-self: start;
      padding-left: 8px;
      font-size: 12px;
      text-transform: uppercase;
    }

    .sb-ps-matches {
      display: flex;
    }

    .sb-ps-match {
      display: grid;
      gap: 8px;
      width: 110px;
      padding: 12px;
      border-right: 1px solid #333a4d;
      background: #262c3d;
    }

    .sb-ps-sheet {
      display: grid;
      gap: 8px;
      padding: 16px;
    }

    .sb-ps-close {
      justify-self: start;
    }
  `,
})
class PageScrollersStoryComponent {
  public masks = input(true);
  public maskHole = input(true);

  protected sheet = createOverlayOpener(sideSheet);
  protected readonly SECTIONS = [1, 2, 3, 4, 5, 6];
  protected readonly GROUPS = [1, 2, 3];
  protected readonly MATCHES = [1, 2, 3];
}

export default {
  title: 'Components/Overlays/Page scrollers behind a side sheet',
  component: PageScrollersStoryComponent,
  decorators: [applicationConfig({ providers: [provideOverlay()] })],
  args: { masks: true, maskHole: true },
} as Meta<PageScrollersStoryComponent>;

export const Default: StoryObj<PageScrollersStoryComponent> = {};
