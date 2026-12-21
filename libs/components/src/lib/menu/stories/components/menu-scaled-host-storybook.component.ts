import { Component, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '../../../button';
import { OverlayBodyComponent } from '../../../overlay/overlay-body.component';
import { OverlayCloseDirective } from '../../../overlay/overlay-close.directive';
import { defineOverlay } from '../../../overlay/overlay-definition';
import { OverlayHeaderDirective } from '../../../overlay/overlay-header.directive';
import { OverlayMainDirective } from '../../../overlay/overlay-main.directive';
import { createOverlayOpener } from '../../../overlay/overlay-opener';
import { OverlayTitleDirective } from '../../../overlay/overlay-title.directive';
import { bottomSheetOverlayStrategy } from '../../../overlay/strategies';
import { MENU_IMPORTS } from '../../menu.imports';

@Component({
  selector: 'et-sb-menu-scaled-sheet',
  template: `
    <div etOverlayHeader>
      <h2 etOverlayTitle>Inside the frame</h2>
    </div>

    <et-overlay-body>
      <p>This sheet and its backdrop cover the scaled frame, not the window.</p>
      <button et-button etOverlayClose size="sm" variant="outline" type="button">Close</button>
    </et-overlay-body>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, OverlayHeaderDirective, OverlayBodyComponent, OverlayTitleDirective, OverlayCloseDirective],
  hostDirectives: [OverlayMainDirective],
})
export class MenuScaledSheetStorybookComponent {}

const scaledSheet = defineOverlay({
  component: MenuScaledSheetStorybookComponent,
  strategies: bottomSheetOverlayStrategy(),
});

@Component({
  selector: 'et-sb-menu-scaled-host',
  template: `
    <div class="et-sb-menu-scaled-page">
      <p>The frame below is drawn at half size with <code>transform: scale(0.5)</code>.</p>

      <div #frame class="et-sb-menu-scaled-frame" data-testid="scaled-frame">
        <div class="et-sb-menu-scaled-frame-bar">
          <div [container]="frame" etMenu>
            <button etMenuTrigger et-button variant="outline" type="button">Actions</button>

            <ng-template etMenuSurface>
              <et-menu>
                <button et-menu-item type="button">Edit</button>
                <button et-menu-item type="button">Duplicate</button>
                <button et-menu-item type="button">Delete</button>
              </et-menu>
            </ng-template>
          </div>

          <button (click)="sheet.open({ container: frame })" et-button variant="outline" type="button">
            Open sheet
          </button>
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [...MENU_IMPORTS, BUTTON_IMPORTS],
  styles: `
    .et-sb-menu-scaled-page {
      display: grid;
      gap: 16px;
      justify-items: start;
    }

    .et-sb-menu-scaled-frame {
      position: relative;
      inline-size: 800px;
      block-size: 600px;
      overflow: hidden;
      transform: scale(0.5);
      transform-origin: 0 0;
      border: 2px solid var(--et-surface-border, currentColor);
      background: var(--et-surface-bg, transparent);
    }

    .et-sb-menu-scaled-frame-bar {
      display: flex;
      gap: 12px;
      padding: 120px 0 0 120px;
    }
  `,
})
export class MenuScaledHostStorybookComponent {
  protected sheet = createOverlayOpener(scaledSheet);
}
