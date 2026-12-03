import { Component, ViewEncapsulation, input } from '@angular/core';
import { Meta, StoryObj, applicationConfig } from '@storybook/angular';
import { BUTTON_IMPORTS } from '../../button';
import { defineOverlay } from '../overlay-definition';
import { createOverlayOpener } from '../overlay-opener';
import { provideOverlay } from '../overlay.imports';
import { bottomSheetOverlayStrategy } from '../strategies';

@Component({
  selector: 'et-sb-sheet-browser-bars-content',
  template: `
    <div class="grid gap-3 px-4 pb-4">
      <span class="text-small uppercase">Menu</span>
      <button class="h-[50px] justify-start" et-button variant="filled">Overview</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Stage 1</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Stage 2</button>
      <button class="h-[50px] justify-start" et-button variant="tonal">Participants</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
})
class SheetBrowserBarsContentComponent {}

const sheetBrowserBars = defineOverlay({
  component: SheetBrowserBarsContentComponent,
  strategies: bottomSheetOverlayStrategy(),
});

@Component({
  selector: 'et-sb-sheet-browser-bars',
  template: `
    @if (hiddenFixedLayer()) {
      <div class="sb-browser-bars-hidden-layer"></div>
    }
    <header class="sb-browser-bars-header grid items-center px-4">Pinned page header</header>
    <main class="grid gap-4 p-4" style="padding-top: 100px">
      <div class="sb-browser-bars-hero grid h-80 items-end rounded-2xl p-4 text-h3">Page behind the sheet</div>
      @for (row of rows; track row) {
        <div class="sb-browser-bars-row grid h-24 items-center rounded-2xl px-4">Row {{ row }}</div>
      }
    </main>
    <button (click)="openSheet()" class="sb-browser-bars-open" et-button>Open sheet</button>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  styles: `
    html,
    body {
      background: #12171e;
    }

    :root {
      --et-overlay-backdrop-color: rgb(10 13 16 / 60%);
    }

    @layer utilities {
      .sb-browser-bars-hero {
        background: linear-gradient(135deg, #2e8b57, #9acd32);
        color: white;
      }

      .sb-browser-bars-header {
        position: fixed;
        inset: 20px 15px auto;
        z-index: 10;
        height: 60px;
        border-radius: 20px;
        background: #19222d;
        color: white;
      }

      .sb-browser-bars-hidden-layer {
        position: fixed;
        inset: 0;
        z-index: 9;
        background: rgb(10 13 16 / 60%);
        opacity: 0;
        pointer-events: none;
      }

      .sb-browser-bars-open {
        position: fixed;
        inset: auto 15px 80px auto;
        z-index: 10;
        height: 48px;
      }

      .sb-browser-bars-row {
        background: #c0392b;
        color: white;
      }
    }
  `,
})
class SheetBrowserBarsStoryComponent {
  public hiddenFixedLayer = input(false);
  public legacyScrollLock = input(false);

  protected rows = Array.from({ length: 12 }, (_, index) => index + 1);
  public sheet = createOverlayOpener(sheetBrowserBars);

  protected openSheet() {
    const ref = this.sheet.open();

    if (!this.legacyScrollLock()) return;

    const root = document.documentElement;
    const scrollY = window.scrollY;

    Object.assign(root.style, {
      position: 'fixed',
      top: `${-scrollY}px`,
      left: '0px',
      right: '0px',
      overflowY: 'scroll',
    });

    ref.afterClosed().subscribe(() => {
      Object.assign(root.style, { position: '', top: '', left: '', right: '', overflowY: '' });
      window.scrollTo(0, scrollY);
    });
  }
}

export default {
  title: 'Components/Overlays/Sheet under the browser bars',
  component: SheetBrowserBarsStoryComponent,
  decorators: [applicationConfig({ providers: [provideOverlay()] })],
} as Meta<SheetBrowserBarsStoryComponent>;

export const Default: StoryObj<SheetBrowserBarsStoryComponent> = {};

export const HiddenFixedLayer: StoryObj<SheetBrowserBarsStoryComponent> = {
  args: { hiddenFixedLayer: true },
};

export const LegacyScrollLock: StoryObj<SheetBrowserBarsStoryComponent> = {
  args: { legacyScrollLock: true },
};

export const LegacyScrollLockWithHiddenLayer: StoryObj<SheetBrowserBarsStoryComponent> = {
  args: { legacyScrollLock: true, hiddenFixedLayer: true },
};
