import {
  DestroyRef,
  Directive,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  inputBinding,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  createComponentId,
  enableAnchoredOverlayPositionExtras,
  injectHostElement,
  injectRenderer,
  optionalBooleanAttribute,
  RuntimeError,
} from '@ethlete/core';
import { OffsetOptions, Padding, Placement } from '@floating-ui/dom';
import { take, tap } from 'rxjs';
import { OverlayConfig, OverlayAutoFocusTarget, OverlayMode, OverlayRole } from '../overlay-config';
import { OVERLAY_ERROR_CODES } from '../overlay-errors';
import { injectOverlayManager } from '../overlay-manager';
import { OverlayRef } from '../overlay-ref';
import { OverlayTemplateHostComponent } from '../overlay-template-host.component';
import { anchoredOverlayStrategy, centeredOverlayStrategy } from '../strategies';
import { OverlayAnchorDirective } from './overlay-anchor.directive';
import { OverlaySurfaceContext, OverlaySurfaceDirective } from './overlay-surface.directive';
import { OverlayTriggerDirective } from './overlay-trigger.directive';

/**
 * Opens a centered modal or non-modal overlay, or anchors a non-modal overlay when an origin is
 * available. Pair it with a trigger and an `etOverlaySurface` template.
 */
@Directive({
  selector: '[etOverlay]',
  exportAs: 'etOverlay',
  host: {
    '[attr.data-overlay-open]': 'open() || null',
    '[attr.data-overlay-mode]': 'mode()',
    '[attr.data-overlay-placement]': 'placement()',
  },
})
export class OverlayDirective {
  private destroyRef = inject(DestroyRef);
  private overlayManager = injectOverlayManager();
  private hostElement = injectHostElement();
  private renderer = injectRenderer();

  public mode = input<OverlayMode>('non-modal');
  // eslint-disable-next-line ethlete/no-native-html-input-name -- deliberately sets the overlay's ARIA role
  public role = input<OverlayRole | undefined>(undefined);
  public open = model(false);

  public disabled = input(false, { transform: booleanAttribute });
  public disableClose = input(false, { transform: booleanAttribute });
  // eslint-disable-next-line ethlete/no-native-html-input-name -- mirrors the native autofocus behaviour on open
  public autoFocus = input<OverlayAutoFocusTarget | string | false | undefined>(undefined);
  public restoreFocus = input(true, { transform: booleanAttribute });
  public hasBackdrop = input<boolean | undefined, unknown>(undefined, { transform: optionalBooleanAttribute });
  public closeOnEscape = input(true, { transform: booleanAttribute });
  public closeOnOutsidePointer = input(true, { transform: booleanAttribute });
  public closeOnNavigation = input(true, { transform: booleanAttribute });
  public hostClass = input<string | string[] | undefined>(undefined);
  public backdropClass = input<string | string[] | undefined>(undefined);
  public panelClass = input<string | string[] | undefined>(undefined);
  /** The element the overlay mounts into instead of the document body. See `OverlayConfig.container`. Applies at the next open. */
  public container = input<HTMLElement | undefined>(undefined);
  /** Floating-ui placement of an anchored overlay. Applies at the next open. */
  public placement = input<Placement>('bottom');
  /** Placements tried when `placement` does not fit. Applies at the next open. */
  public fallbackPlacements = input<Placement[] | undefined>(undefined);
  /** Distance between the overlay and its anchor. Applies at the next open. */
  public offset = input<OffsetOptions | null>(8);
  /** Minimum distance between the overlay and the viewport edges. Applies at the next open. */
  public viewportPadding = input<Padding | null>(8);
  /** Constrains the overlay's size to the available space. Applies at the next open. */
  public autoResize = input(false, { transform: booleanAttribute });
  /** Shrinks the overlay into its current side above this many pixels instead of flipping. Applies at the next open. */
  public minAvailableSpace = input<number | undefined>(undefined);
  /** Slides the overlay along its axis to keep it in the viewport. Applies at the next open. */
  public shift = input(true, { transform: booleanAttribute });
  /** Hides the overlay while its anchor is outside the viewport. Applies at the next open. */
  public autoHide = input(false, { transform: booleanAttribute });
  /** Closes the overlay instead of hiding it when its anchor leaves the viewport. Applies at the next open. */
  public autoCloseIfReferenceHidden = input(false, { transform: booleanAttribute });
  /** Matches the overlay's width to its anchor. Applies at the next open. */
  public mirrorWidth = input(false, { transform: booleanAttribute });
  /** Emits for every click on the backdrop, whether or not it closes the overlay. */
  public backdropClick = output<MouseEvent>();

  /** @internal */
  public registeredAnchor = signal<OverlayAnchorDirective | null>(null);
  /** @internal */
  public registeredSurface = signal<OverlaySurfaceDirective | null>(null);
  /** @internal */
  public registeredTrigger = signal<OverlayTriggerDirective | null>(null);
  /** @internal */
  public overlayRef = signal<OverlayRef<OverlayTemplateHostComponent, unknown> | null>(null);

  /** The `id` of the mounted overlay element, referenced by the trigger's `aria-controls`. */
  public readonly panelId = createComponentId('et-overlay-panel');

  public isMounted = computed(() => this.overlayRef() !== null);

  private isClosing = false;
  private isDestroyed = false;

  private originElement = computed(() => {
    return (
      this.registeredAnchor()?.elementRef?.nativeElement ?? this.registeredTrigger()?.elementRef?.nativeElement ?? null
    );
  });

  constructor() {
    effect(() => {
      const disabled = this.disabled();
      const shouldBeOpen = this.open();
      const currentRef = this.overlayRef();

      if (disabled) {
        if (currentRef) {
          untracked(() => this.hide());
        }

        if (shouldBeOpen) {
          untracked(() => {
            this.open.set(false);
          });
        }

        return;
      }

      if (shouldBeOpen && !currentRef) {
        untracked(() => {
          this.mountOverlay();
        });

        return;
      }

      if (!shouldBeOpen && currentRef) {
        untracked(() => {
          currentRef.close();

          if (!this.isClosing) {
            this.open.set(true);
          }
        });
      }
    });

    this.destroyRef.onDestroy(() => {
      // the open model is already destroyed here, so the close must not write it
      this.isDestroyed = true;
      this.overlayRef()?.forceClose();
    });

    if (ngDevMode) {
      afterNextRender(() => {
        if (!this.registeredSurface()) {
          throw new RuntimeError(
            OVERLAY_ERROR_CODES.MISSING_OVERLAY_SURFACE,
            '[OverlayDirective] Overlay surface not found. Add <ng-template etOverlaySurface> inside the [etOverlay] element.',
            { element: this.hostElement },
          );
        }
      });
    }
  }

  public show() {
    if (this.disabled()) {
      return;
    }

    if (!this.open()) {
      this.open.set(true);
    }
  }

  public hide(result?: unknown) {
    const overlayRef = this.overlayRef();

    if (overlayRef) {
      overlayRef.close(result);

      return;
    }

    if (this.open()) {
      this.open.set(false);
    }
  }

  public toggle() {
    if (this.open()) {
      this.hide();

      return;
    }

    this.show();
  }

  /** @internal */
  public unregisterTrigger(trigger: OverlayTriggerDirective) {
    if (this.registeredTrigger() === trigger) {
      this.registeredTrigger.set(null);
    }
  }

  /** @internal */
  public unregisterAnchor(anchor: OverlayAnchorDirective) {
    if (this.registeredAnchor() === anchor) {
      this.registeredAnchor.set(null);
    }
  }

  /** @internal */
  public unregisterSurface(surface: OverlaySurfaceDirective) {
    if (this.registeredSurface() === surface) {
      this.registeredSurface.set(null);
    }
  }

  private mountOverlay() {
    const surface = this.registeredSurface();
    if (!surface) {
      return;
    }

    const templateContext: OverlaySurfaceContext = {
      $implicit: this,
      overlay: this,
      close: (result?: unknown) => this.hide(result),
    };

    const origin = this.originElement();
    const isAnchored = this.mode() === 'non-modal' && origin !== null;

    if (isAnchored) {
      enableAnchoredOverlayPositionExtras();
    }
    const config: OverlayConfig = {
      id: this.panelId,
      autoFocus: this.autoFocus(),
      backdropClass: this.backdropClass(),
      closeOnEscape: this.closeOnEscape(),
      closeOnOutsidePointer: this.closeOnOutsidePointer(),
      closeOnNavigation: this.closeOnNavigation(),
      container: this.container(),
      bindings: [inputBinding('template', () => surface.templateRef), inputBinding('context', () => templateContext)],
      disableClose: this.disableClose(),
      hasBackdrop: this.hasBackdrop(),
      hostClass: this.hostClass(),
      mode: this.mode(),
      origin: isAnchored ? origin : undefined,
      panelClass: this.panelClass(),
      strategies: isAnchored
        ? anchoredOverlayStrategy({
            containerClass: 'et-overlay--anchored',
            placement: this.placement(),
            fallbackPlacements: this.fallbackPlacements(),
            offset: this.offset(),
            viewportPadding: this.viewportPadding(),
            autoResize: this.autoResize(),
            minAvailableSpace: this.minAvailableSpace(),
            shift: this.shift(),
            autoHide: this.autoHide(),
            autoCloseIfReferenceHidden: this.autoCloseIfReferenceHidden(),
            mirrorWidth: this.mirrorWidth(),
          })
        : centeredOverlayStrategy({
            containerClass: 'et-overlay--centered',
          }),
      restoreFocus: this.restoreFocus(),
      role: this.role(),
    };
    const overlayRef = this.overlayManager.open<OverlayTemplateHostComponent>(OverlayTemplateHostComponent, config);
    const overlayHost = overlayRef.elements?.hostElement;

    if (overlayHost) {
      this.renderer.setAttribute(overlayHost, 'id', this.panelId);
    }

    this.overlayRef.set(overlayRef);

    overlayRef
      .backdropClick()
      .pipe(
        tap((event) => this.backdropClick.emit(event)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    overlayRef
      .beforeClosed()
      .pipe(
        take(1),
        tap(() => {
          this.isClosing = true;

          if (this.open() && !this.isDestroyed) {
            this.open.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    overlayRef
      .afterClosed()
      .pipe(
        take(1),
        tap(() => {
          this.isClosing = false;
          this.overlayRef.set(null);

          if (this.open() && !this.isDestroyed) {
            this.open.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }
}
