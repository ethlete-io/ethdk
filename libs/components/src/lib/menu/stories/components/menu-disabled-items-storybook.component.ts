import { Component, ViewEncapsulation, signal } from '@angular/core';
import { BUTTON_IMPORTS } from '../../../button';
import { MENU_IMPORTS } from '../../menu.imports';

@Component({
  selector: 'et-sb-menu-disabled-items',
  template: `
    <div class="grid justify-items-start gap-4 p-8 font-sans">
      <div etMenu>
        <button etMenuTrigger et-button size="sm" variant="outline" type="button">Actions</button>

        <ng-template etMenuSurface>
          <et-menu>
            <button et-menu-item type="button">Rename</button>
            <button [disabled]="true" (click)="countClick()" et-menu-item type="button">Submit</button>
            <a [disabled]="true" (click)="countClick()" et-menu-item href="#report">Open report</a>
            <et-menu-checkbox-item [disabled]="true" (click)="countClick()">Notify</et-menu-checkbox-item>

            <div etMenu>
              <button [disabled]="true" (click)="countClick()" et-menu-item etMenuTrigger type="button">Share</button>

              <ng-template etMenuSurface>
                <et-menu>
                  <button et-menu-item type="button">Copy link</button>
                </et-menu>
              </ng-template>
            </div>
          </et-menu>
        </ng-template>
      </div>

      <p class="m-0">Clicks: {{ clicks() }}</p>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [...MENU_IMPORTS, BUTTON_IMPORTS],
})
export class MenuDisabledItemsStorybookComponent {
  protected clicks = signal(0);

  protected countClick() {
    this.clicks.update((clicks) => clicks + 1);
  }
}
