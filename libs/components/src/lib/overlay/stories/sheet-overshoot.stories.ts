import { Component, ViewEncapsulation } from '@angular/core';
import { Meta, StoryObj, applicationConfig } from '@storybook/angular';
import { BUTTON_IMPORTS } from '../../button';
import { defineOverlay } from '../overlay-definition';
import { createOverlayOpener } from '../overlay-opener';
import { provideOverlay } from '../overlay.imports';
import { bottomSheetOverlayStrategy } from '../strategies';

@Component({
  selector: 'et-sb-sheet-with-app-shadow-content',
  template: `
    <div class="grid gap-3 px-4 pb-4">
      <button class="h-[50px] justify-start" et-button variant="filled">Summary</button>
      <span class="text-small uppercase">Items</span>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 1</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 2</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 3</button>
      <span class="text-small uppercase">More items</span>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 4</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 5</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Item 6</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
})
class SheetWithAppShadowContentComponent {}

const sheetWithAppShadow = defineOverlay({
  component: SheetWithAppShadowContentComponent,
  strategies: bottomSheetOverlayStrategy({ containerClass: ['sb-pane-rounded', 'sb-pane-shadow'] }),
});

@Component({
  selector: 'et-sb-sheet-with-app-shadow',
  template: `
    <main class="grid gap-4 p-4">
      <h2 class="text-h4">Sheet with app shadow</h2>
      <button (click)="sheet.open()" class="justify-self-start" et-button>Open sheet</button>
      <div class="fixed inset-x-0 bottom-0 flex h-12 items-center bg-et-tone-fill px-4 text-et-tone-on-fill">
        Page content
      </div>
    </main>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  styles: `
    @layer utilities {
      .sb-pane-rounded {
        border-start-start-radius: 1rem;
        border-start-end-radius: 1rem;
      }

      .sb-pane-shadow {
        box-shadow: 0 0 3rem 0 #0a0d1080;
      }
    }
  `,
})
class SheetWithAppShadowStoryComponent {
  protected sheet = createOverlayOpener(sheetWithAppShadow);
}

export default {
  title: 'Components/Overlays/Sheet overshoot',
  component: SheetWithAppShadowStoryComponent,
  decorators: [applicationConfig({ providers: [provideOverlay()] })],
} as Meta<SheetWithAppShadowStoryComponent>;

export const WithAppShadow: StoryObj<SheetWithAppShadowStoryComponent> = {
  name: 'Sheet with app shadow',
};
