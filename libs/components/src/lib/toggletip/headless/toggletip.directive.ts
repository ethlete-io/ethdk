import {
  DestroyRef,
  Directive,
  ElementRef,
  TemplateRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  inputBinding,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { COLOR_PROVIDER, RuntimeError, enableAnchoredOverlayPositionExtras, injectRenderer } from '@ethlete/core';
import { OffsetOptions, Padding, Placement } from '@floating-ui/dom';
import { tap } from 'rxjs';
import { injectReportError } from '../../internals/report-error';
import { OverlayConfig, OverlayRef, anchoredOverlayStrategy } from '../../overlay';
import { mountFloatingPanelStyles } from '../../overlay/floating-panel-styles.component';
import { mountFloatingTipStyles } from '../../overlay/floating-tip-styles.component';
import { injectOverlayManager } from '../../overlay/overlay-manager';
import { TOGGLETIP_ERROR_CODES } from '../toggletip-errors';
import { ToggletipComponent } from '../toggletip.component';
import { createIdFactory } from '../../internals/id-factory';
import { ToggletipContent } from './toggletip.types';

const createToggletipId = /* @__PURE__ */ createIdFactory('et-toggletip');

/**
 * Headless toggletip: a small anchored popover with `content` that opens on click, unlike a
 * tooltip that opens on hover. Set `placement` and `ariaLabel`.
 */
@Directive({
  selector: '[etToggletip]',
  exportAs: 'etToggletip',
  host: {
    '(click)': 'toggle()',
    '(keydown.escape)': 'hide()',
    '[attr.aria-controls]': 'controls()',
    '[attr.aria-expanded]': 'expanded()',
    '[attr.aria-haspopup]': 'popupRole()',
    '[attr.data-toggletip-open]': 'isOpen() || null',
  },
})
export class ToggletipDirective {
  private destroyRef = inject(DestroyRef);
  private reportError = injectReportError();
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private colorProvider = inject(COLOR_PROVIDER, { optional: true });
  private renderer = injectRenderer();

  private overlayManager = injectOverlayManager();

  public content = input<ToggletipContent | null>(null, { alias: 'etToggletip' });
  public ariaLabel = input<string | null>(null, { alias: 'etToggletipAriaLabel' });
  public ariaLabelledBy = input<string | null>(null, { alias: 'etToggletipAriaLabelledBy' });
  public placement = input<Placement>('top');
  public fallbackPlacements = input<Placement[] | undefined>(undefined);
  public offset = input<OffsetOptions | null>(10);
  /**
   * How close the arrow may get to the panel's corners. Must clear the panel's border radius
   * (`--_et-floating-tip-radius`, 16px) or the arrow's base rides into the rounded corner - which is what
   * happens on aligned placements (`bottom-end`, `left-start`, …) and whenever `shift` pushes a panel
   * off center near a viewport edge.
   */
  public arrowPadding = input<Padding | null>(20);
  public viewportPadding = input<Padding | null>(8);
  public disabled = input(false, { alias: 'etToggletipDisabled', transform: booleanAttribute });
  public open = model(false, { alias: 'etToggletipOpen' });

  /** @internal Set by `etToggletipTrigger` while its button is inactive; composes with `disabled` instead of overwriting it. */
  public triggerInactive = signal(false);

  private effectiveDisabled = computed(() => this.disabled() || this.triggerInactive());

  /** @internal */
  public overlayRef = signal<OverlayRef<ToggletipComponent, unknown> | null>(null);

  private toggletipId = createToggletipId();
  private contentId = `${this.toggletipId}-content`;
  private resolvedAriaLabel = computed(() => {
    if (this.ariaLabelledBy()) {
      return null;
    }

    const ariaLabel = this.ariaLabel();
    if (ariaLabel) {
      return ariaLabel;
    }

    const content = this.content();
    return typeof content === 'string' ? content : null;
  });
  private effectiveContent = computed(() => {
    const content = this.content();

    return typeof content === 'string' && content.trim() === '' ? null : content;
  });
  private resolvedAriaDescribedBy = computed(() => {
    const content = this.content();

    if (content instanceof TemplateRef) {
      return this.contentId;
    }

    return this.ariaLabel() || this.ariaLabelledBy() ? this.contentId : null;
  });

  constructor() {
    mountFloatingPanelStyles();
    mountFloatingTipStyles();

    effect(() => {
      const content = this.effectiveContent();
      const disabled = this.effectiveDisabled();

      if ((content === null || disabled) && this.open()) {
        untracked(() => {
          this.open.set(false);
        });
      }
    });

    effect(() => {
      const content = this.effectiveContent();
      const disabled = this.effectiveDisabled();
      const open = this.open();

      if (!open || disabled || content === null) {
        untracked(() => {
          this.closeOverlay();
        });

        return;
      }

      if (!this.overlayRef()) {
        untracked(() => {
          this.mountToggletip(content);
        });
      }
    });

    effect(() => {
      const hostElement = this.overlayRef()?.elements?.hostElement;

      if (!hostElement) {
        return;
      }

      this.renderer.setAttributes(hostElement, {
        'aria-label': this.resolvedAriaLabel(),
        'aria-labelledby': this.ariaLabelledBy(),
        'aria-describedby': this.resolvedAriaDescribedBy(),
      });
    });

    this.destroyRef.onDestroy(() => {
      const overlayRef = this.overlayRef();

      this.overlayRef.set(null);
      overlayRef?.close();
    });
  }

  public toggle() {
    if (this.effectiveDisabled() || this.effectiveContent() === null) {
      this.hide();

      return;
    }

    this.open.update((open) => !open);
  }

  public show() {
    if (this.effectiveDisabled() || this.effectiveContent() === null) {
      return;
    }

    this.open.set(true);
  }

  public hide() {
    this.open.set(false);
  }

  public isOpen() {
    return this.open();
  }

  public controls() {
    return this.open() ? this.toggletipId : null;
  }

  public expanded() {
    return this.effectiveContent() && !this.effectiveDisabled() ? this.open() : null;
  }

  public popupRole() {
    return this.effectiveContent() && !this.effectiveDisabled() ? 'dialog' : null;
  }

  private mountToggletip(content: ToggletipContent) {
    if (this.overlayRef()) {
      return;
    }

    if (content instanceof TemplateRef && !this.ariaLabel() && !this.ariaLabelledBy()) {
      if (ngDevMode) {
        this.reportError(
          new RuntimeError(
            TOGGLETIP_ERROR_CODES.TEMPLATE_TOGGLETIP_REQUIRES_LABEL,
            '[ToggletipDirective] Template toggletips require etToggletipAriaLabel or etToggletipAriaLabelledBy so the dialog has an accessible name.',
          ),
        );
      }

      this.open.set(false);

      return;
    }

    enableAnchoredOverlayPositionExtras();

    const hostElement = this.elementRef.nativeElement;
    const config: OverlayConfig = {
      id: this.toggletipId,
      bindings: [
        inputBinding('toggletipId', () => this.toggletipId),
        inputBinding('contentId', () => this.contentId),
        inputBinding('content', () => this.content() ?? content),
        inputBinding('colorProvider', () => this.colorProvider ?? null),
      ],
      role: 'dialog',
      ariaLabel: this.resolvedAriaLabel(),
      ariaLabelledBy: this.ariaLabelledBy(),
      ariaDescribedBy: this.resolvedAriaDescribedBy(),
      disableClose: false,
      hasBackdrop: false,
      mode: 'non-modal',
      origin: hostElement,
      closeOnEscape: true,
      closeOnOutsidePointer: 'except-origin',
      panelClass: 'et-toggletip-panel',
      strategies: anchoredOverlayStrategy({
        containerClass: ['et-overlay--toggletip', 'et-floating-panel'],
        arrow: true,
        placement: this.placement(),
        fallbackPlacements: this.fallbackPlacements(),
        offset: this.offset(),
        arrowPadding: this.arrowPadding(),
        viewportPadding: this.viewportPadding(),
        shift: true,
        autoHide: true,
        autoCloseIfReferenceHidden: true,
      }),
      restoreFocus: true,
      autoFocus: 'first-tabbable',
    };
    const overlayRef = this.overlayManager.open<ToggletipComponent>(ToggletipComponent, config);

    this.overlayRef.set(overlayRef);

    overlayRef
      .beforeClosed()
      .pipe(
        tap(() => {
          if (this.overlayRef() === overlayRef && this.open()) {
            this.open.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    overlayRef
      .afterClosed()
      .pipe(
        tap(() => {
          if (this.overlayRef() === overlayRef) {
            this.overlayRef.set(null);
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private closeOverlay() {
    this.overlayRef()?.close();
  }
}
