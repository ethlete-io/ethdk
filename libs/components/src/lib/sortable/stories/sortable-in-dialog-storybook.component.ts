import { Component, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '../../button';
import { injectOverlayManager } from '../../overlay/overlay-manager';
import { OVERLAY_CONTENT_IMPORTS } from '../../overlay/overlay.imports';
import { dialogOverlayStrategy } from '../../overlay/strategies';
import { SortableStorybookComponent } from './sortable-storybook.component';

@Component({
  selector: 'et-sb-sortable-in-dialog-content',
  template: `
    <div etOverlayMain>
      <div etOverlayHeader>
        <h2 class="text-h6 font-title" et-overlay-title>Queue</h2>
      </div>
      <div et-overlay-body>
        <et-sb-sortable scrollBox />
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [OVERLAY_CONTENT_IMPORTS, SortableStorybookComponent],
})
export class SortableInDialogContentComponent {}

@Component({
  selector: 'et-sb-sortable-in-dialog',
  template: `
    <div class="p-8 font-sans">
      <button (click)="openDialog()" et-button size="sm">Open queue</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
})
export class SortableInDialogStorybookComponent {
  private overlayManager = injectOverlayManager();

  protected openDialog() {
    this.overlayManager.open(SortableInDialogContentComponent, { strategies: dialogOverlayStrategy() });
  }
}
