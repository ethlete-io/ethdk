import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ViewEncapsulation, effect, inject, input, inputBinding, signal } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { Breakpoint } from '@ethlete/core';
import { BUTTON_IMPORTS } from '../../../button';
import { FORM_FIELD_IMPORTS } from '../../../forms/form-field';
import { INPUT_IMPORTS } from '../../../forms/input';
import { TAB_IMPORTS } from '../../../tabs';
import { OverlayConfig } from '../../overlay-config';
import { injectOverlayManager } from '../../overlay-manager';
import { OVERLAY_REF } from '../../overlay-ref';
import { OVERLAY_CONTENT_IMPORTS } from '../../overlay.imports';
import {
  anchoredDialogOverlayStrategy,
  bottomSheetOverlayStrategy,
  dialogOverlayStrategy,
  fullScreenDialogOverlayStrategy,
  leftSheetOverlayStrategy,
  rightSheetOverlayStrategy,
  topSheetOverlayStrategy,
  transformingBottomSheetToDialogOverlayStrategy,
  transformingFullScreenDialogToDialogOverlayStrategy,
  transformingFullScreenDialogToRightSheetOverlayStrategy,
} from '../../strategies';

@Component({
  selector: 'et-sb-overlay-example',
  template: `
    <div etOverlayMain>
      <div etOverlayHeader>
        <h2 class="text-h6 font-title" et-overlay-title>Example overlay</h2>
      </div>

      <div dividers="dynamic" et-overlay-body>
        <div class="flex max-w-md flex-col gap-4 text-base text-white/80">
          @if (withSearch()) {
            <et-form-field>
              <et-label>Search</et-label>
              <et-input [formField]="searchForm.query" type="search" />
            </et-form-field>
          }

          @for (paragraph of PARAGRAPHS; track $index) {
            <p>{{ paragraph }}</p>
          }
        </div>
      </div>

      <div class="flex justify-end gap-3" etOverlayFooter>
        @if (overlayRef.layout() === 'bottom-sheet') {
          <button (click)="stackSheet()" et-button size="sm" variant="tonal">Stack a sheet</button>
        }
        <button et-button etOverlayClose size="sm" variant="outline">Cancel</button>
        <button et-button etOverlayClose="confirmed" size="sm">Confirm</button>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS, FORM_FIELD_IMPORTS, INPUT_IMPORTS, FormField],
})
export class OverlayExampleOverlayComponent {
  protected overlayRef = inject(OVERLAY_REF);

  private overlayManager = injectOverlayManager();
  public withSearch = input(false);
  protected readonly searchForm = form(signal({ query: '' }));

  protected readonly PARAGRAPHS = [
    'The overlay body scrolls independently while the header and footer stay pinned in place.',
    'Dialogs are capped at 80% of the viewport height by default, so long content like this scrolls instead of growing past the screen.',
    'The divider lines above and below the body are dynamic - they only appear once the content behind them is actually scrolled out of view.',
    'Resize the viewport while a transforming overlay is open to watch it switch strategies without remounting its content.',
    'Sheets can be dragged past their edge; the pane visually extends so no gap appears while over-dragging.',
    'Anchored overlays follow their origin element and flip or shrink when they would otherwise leave the viewport.',
    'Focus is trapped inside the overlay while it is open and restored to the trigger once it closes.',
    'Pressing Escape or clicking the backdrop closes the overlay unless closing is explicitly disabled.',
    'The confirm button below closes this overlay with the result value "confirmed".',
    'Everything you see here - header, body, footer, dividers - is composed from the overlay content primitives.',
  ];

  protected stackSheet() {
    this.overlayManager.open(OverlayExampleOverlayComponent, { strategies: bottomSheetOverlayStrategy() });
  }
}

@Component({
  selector: 'et-sb-overlay-tabs-example',
  template: `
    <div etOverlayMain>
      <div etOverlayHeader>
        <h2 class="text-h6 font-title" et-overlay-title>Match games</h2>
      </div>

      <div et-overlay-body>
        <et-tab-group fit="fill">
          @for (game of GAMES; track game) {
            <et-tab>
              <ng-template etTabLabel>
                <div class="flex flex-col items-center">
                  <p class="m-0 font-semibold">Game {{ game }}</p>
                  <span class="text-xs text-white/60">Best of 9</span>
                </div>
              </ng-template>
              <p class="p-4 text-base text-white/80">Details of game {{ game }}.</p>
            </et-tab>
          }
        </et-tab-group>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [OVERLAY_CONTENT_IMPORTS, TAB_IMPORTS],
})
export class OverlayTabsExampleOverlayComponent {
  protected readonly GAMES = [1, 2, 3, 4, 5, 6, 7, 8, 9];
}

@Component({
  selector: 'et-sb-overlay-popover',
  template: `
    <div class="flex min-w-40 flex-col gap-1 p-2">
      <button et-button etOverlayClose size="sm" variant="transparent">Profile</button>
      <button et-button etOverlayClose size="sm" variant="transparent">Settings</button>
      <button et-button etOverlayClose size="sm" variant="transparent">Sign out</button>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
})
export class OverlayPopoverExampleComponent {}

@Component({
  selector: 'et-sb-overlay',
  template: `
    <div class="flex flex-col gap-8 p-8 font-sans">
      <header class="flex flex-col gap-1">
        <h2 class="text-h5 font-title">Overlays</h2>
        <p class="text-small text-white/60">
          Dialogs, sheets and transforming strategies built on the overlay primitives.
        </p>
      </header>

      <section class="flex flex-col gap-3">
        <h3 class="text-small font-semibold uppercase tracking-widest text-white/50">Dialogs</h3>
        <div class="flex flex-wrap gap-4">
          <button (click)="openDialog()" et-button size="sm">Dialog</button>
          <button (click)="openAnchoredDialog($event)" et-button size="sm" variant="tonal">Anchored dialog</button>
          <button (click)="openArrowAnchored($event)" et-button size="sm" variant="tonal" data-sb-arrow-anchor>
            Arrow at this button
          </button>
          <button (click)="openAnchoredPopover($event)" et-button size="sm" variant="tonal">
            Anchored popover (arrow)
          </button>
          <button (click)="openFullScreen($event)" et-button size="sm" variant="outline">Full-screen dialog</button>
        </div>
      </section>

      <section class="flex flex-col gap-3">
        <h3 class="text-small font-semibold uppercase tracking-widest text-white/50">Sheets (drag to dismiss)</h3>
        <div class="flex flex-wrap gap-4">
          <button (click)="openBottomSheet()" et-button size="sm">Bottom sheet</button>
          <button (click)="openTopSheet()" et-button size="sm">Top sheet</button>
          <button (click)="openLeftSheet()" et-button size="sm">Left sheet</button>
          <button (click)="openRightSheet()" et-button size="sm">Right sheet</button>
          <button (click)="openRightSheetWithTabs()" et-button size="sm" variant="tonal">Right sheet (tabs)</button>
          <button (click)="openSnappingBottomSheet()" et-button size="sm" variant="tonal">
            Bottom sheet (snap points)
          </button>
          <button (click)="openBottomSheetWithSearch()" et-button size="sm" variant="tonal">
            Bottom sheet (search)
          </button>
        </div>
      </section>

      <section class="flex flex-col gap-3">
        <h3 class="text-small font-semibold uppercase tracking-widest text-white/50">
          Transforming (resize while open)
        </h3>
        <div class="flex flex-wrap gap-4">
          <button (click)="openBottomSheetToDialog()" et-button size="sm">Bottom sheet → dialog</button>
          <button (click)="openFullScreenToDialog($event)" et-button size="sm">Full-screen → dialog</button>
          <button (click)="openFullScreenToRightSheet($event)" et-button size="sm">Full-screen → right sheet</button>
        </div>
      </section>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  styles: `
    /* Surface, border and radius now come from the overlay pane defaults; these only tweak the
       radius per kind to show it can be overridden per instance. */
    .et-overlay--dialog.et-sb-overlay-panel,
    .et-overlay--anchored-dialog.et-sb-overlay-panel {
      border-radius: 12px;
    }

    .et-overlay--bottom-sheet.et-sb-overlay-panel {
      border-radius: 12px 12px 0 0;
    }

    .et-overlay--top-sheet.et-sb-overlay-panel {
      border-radius: 0 0 12px 12px;
    }
  `,
})
export class OverlayStorybookComponent {
  private overlayManager = injectOverlayManager();
  private document = inject(DOCUMENT);

  /**
   * Overlays are portaled to the body, so they inherit their writing direction from the document
   * root - not from this component. Toggling it here is the only way to see a side sheet dock,
   * animate and drag toward the inline-start/end edge under `dir="rtl"`.
   */
  public direction = input<'' | 'rtl'>('');
  private readonly TRANSFORM_BREAKPOINT: Breakpoint = 'md';

  constructor() {
    const root = this.document.documentElement;
    const initialDir = root.dir;

    effect(() => (root.dir = this.direction() || initialDir));
    inject(DestroyRef).onDestroy(() => (root.dir = initialDir));
  }

  protected openDialog() {
    this.open({ strategies: dialogOverlayStrategy() });
  }

  protected openAnchoredDialog(origin: Event) {
    this.open({ strategies: anchoredDialogOverlayStrategy({ minWidth: 500 }), origin });
  }

  protected openArrowAnchored(event: Event) {
    const button = event.currentTarget as HTMLElement;

    this.open({
      strategies: anchoredDialogOverlayStrategy({ minWidth: 500, placement: 'bottom-start', arrowAnchor: button }),
      origin: button.parentElement ?? button,
    });
  }

  protected openAnchoredPopover(origin: Event) {
    this.overlayManager.open(OverlayPopoverExampleComponent, {
      strategies: anchoredDialogOverlayStrategy({ placement: 'bottom', minWidth: 'unset' }),
      origin,
      // the pane's default border lets the arrow overlap it and continue it on its protruding edges
      panelClass: 'et-sb-overlay-panel',
    });
  }

  protected openFullScreen(origin: Event) {
    this.open({ strategies: fullScreenDialogOverlayStrategy(), origin });
  }

  protected openBottomSheet() {
    this.open({ strategies: bottomSheetOverlayStrategy() });
  }

  /**
   * Snap points are fractions of the sheet's own height, so `0.4` and `0.7` park it 40% and 70% of
   * the way out. A flick moves one point at a time; flicking past the last one dismisses.
   */
  protected openSnappingBottomSheet() {
    this.open({
      strategies: bottomSheetOverlayStrategy({
        dragToDismiss: { direction: 'to-bottom', snapPoints: [0, 0.4, 0.7] },
      }),
    });
  }

  protected openBottomSheetWithSearch() {
    this.open({
      strategies: bottomSheetOverlayStrategy(),
      bindings: [inputBinding('withSearch', () => true)],
    });
  }

  protected openTopSheet() {
    this.open({ strategies: topSheetOverlayStrategy() });
  }

  protected openLeftSheet() {
    this.open({ strategies: leftSheetOverlayStrategy() });
  }

  protected openRightSheet() {
    this.open({ strategies: rightSheetOverlayStrategy() });
  }

  protected openRightSheetWithTabs() {
    this.overlayManager.open(OverlayTabsExampleOverlayComponent, {
      strategies: rightSheetOverlayStrategy(),
      panelClass: 'et-sb-overlay-panel',
    });
  }

  protected openBottomSheetToDialog() {
    this.open({
      strategies: transformingBottomSheetToDialogOverlayStrategy({ breakpoint: this.TRANSFORM_BREAKPOINT }),
    });
  }

  protected openFullScreenToDialog(origin: Event) {
    this.open({
      strategies: transformingFullScreenDialogToDialogOverlayStrategy({ breakpoint: this.TRANSFORM_BREAKPOINT }),
      origin,
    });
  }

  protected openFullScreenToRightSheet(origin: Event) {
    this.open({
      strategies: transformingFullScreenDialogToRightSheetOverlayStrategy({ breakpoint: this.TRANSFORM_BREAKPOINT }),
      origin,
    });
  }

  private open(config: OverlayConfig) {
    this.overlayManager.open(OverlayExampleOverlayComponent, {
      ...config,
      panelClass: 'et-sb-overlay-panel',
    });
  }
}
