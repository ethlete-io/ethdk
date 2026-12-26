import { Directive, afterNextRender, computed, effect, inject, untracked } from '@angular/core';
import { injectHostElement, RuntimeError } from '@ethlete/core';
import { CAROUSEL_ERROR_CODES } from '../carousel-errors';
import { CAROUSEL_AUTOPLAY_HOLD_TOKEN, CAROUSEL_AUTOPLAY_TOKEN, CAROUSEL_TOKEN } from './carousel.tokens';

const selectorOf = (directiveName: string) => `et${directiveName.replace('Directive', '')}`;

const assertInsideCarousel = (hasCarousel: boolean, directiveName: string) => {
  if (ngDevMode) {
    const element = injectHostElement();

    afterNextRender(() => {
      if (!hasCarousel) {
        throw new RuntimeError(
          CAROUSEL_ERROR_CODES.PART_OUTSIDE_CAROUSEL,
          `[${directiveName}] ${selectorOf(directiveName)} must be placed inside an [etCarousel] element ` +
            '(e.g. <et-carousel>).',
          { element },
        );
      }
    });
  }
};

/**
 * Moves the carousel one slide back. Put it on a `<button>`; it labels itself, and reports
 * `aria-disabled` at the first slide of a carousel that doesn't loop rather than going native-disabled, so
 * the control keeps its place in the tab order.
 */
@Directive({
  selector: '[etCarouselPrevious]',
  exportAs: 'etCarouselPrevious',
  host: {
    type: 'button',
    '[attr.aria-label]': 'label()',
    '[attr.aria-disabled]': 'isDisabled() ? "true" : null',
    '(click)': 'go()',
  },
})
export class CarouselPreviousDirective {
  private carousel = inject(CAROUSEL_TOKEN, { optional: true });

  protected label = computed(() => this.carousel?.resolvedLabels().previous ?? null);
  protected isDisabled = computed(() => !(this.carousel?.canGoPrevious() ?? false));

  constructor() {
    assertInsideCarousel(!!this.carousel, 'CarouselPreviousDirective');
  }

  protected go() {
    this.carousel?.previous();
  }
}

/** Moves the carousel one slide on. Mirror of {@link CarouselPreviousDirective}. */
@Directive({
  selector: '[etCarouselNext]',
  exportAs: 'etCarouselNext',
  host: {
    type: 'button',
    '[attr.aria-label]': 'label()',
    '[attr.aria-disabled]': 'isDisabled() ? "true" : null',
    '(click)': 'go()',
  },
})
export class CarouselNextDirective {
  private carousel = inject(CAROUSEL_TOKEN, { optional: true });

  protected label = computed(() => this.carousel?.resolvedLabels().next ?? null);
  protected isDisabled = computed(() => !(this.carousel?.canGoNext() ?? false));

  constructor() {
    assertInsideCarousel(!!this.carousel, 'CarouselNextDirective');
  }

  protected go() {
    this.carousel?.next();
  }
}

/**
 * Stops and restarts autoplay - the control WCAG 2.2.2 requires whenever a carousel moves on its own.
 * Registering it is what satisfies the dev-mode check in `etCarouselAutoplay`.
 *
 * Its label follows whether autoplay is actually running, for any `pauseReason()`. Under reduced motion it is
 * `aria-disabled`, since starting would change nothing.
 *
 * It belongs inside the carousel, or inside an `etCarouselAutoplayHold` element of it.
 */
@Directive({
  selector: '[etCarouselPlayToggle]',
  exportAs: 'etCarouselPlayToggle',
  host: {
    type: 'button',
    '[attr.aria-label]': 'label()',
    '[attr.aria-disabled]': 'isDisabled() ? "true" : null',
    '(click)': 'toggle()',
    '(pointerenter)': 'setPointerOn($event, true)',
    '(pointerleave)': 'setPointerOn($event, false)',
    '(focus)': 'setFocusOn(true)',
    '(blur)': 'setFocusOn(false)',
  },
})
export class CarouselPlayToggleDirective {
  private carousel = inject(CAROUSEL_TOKEN, { optional: true });
  private parentAutoplay = inject(CAROUSEL_AUTOPLAY_TOKEN, { optional: true });
  private outsideHold = inject(CAROUSEL_AUTOPLAY_HOLD_TOKEN, { optional: true });
  private autoplay = computed(() => this.parentAutoplay ?? this.outsideHold?.autoplay() ?? null);
  private isPointerOn = false;
  private isFocusOn = false;

  /** Whether autoplay is currently running. */
  public isPlaying = computed(() => this.autoplay()?.isPlaying() ?? false);

  protected isDisabled = computed(() => this.autoplay()?.pauseReason() === 'reduced-motion');

  protected label = computed(() => {
    const labels = (this.carousel ?? this.autoplay()?.carousel)?.resolvedLabels();

    if (!labels) return null;

    return this.isPlaying() ? labels.pause : labels.play;
  });

  constructor() {
    effect((onCleanup) => {
      const autoplay = this.autoplay();

      if (!autoplay) return;

      untracked(() => autoplay.pauseControl.set(this));

      onCleanup(() => {
        if (autoplay.pauseControl() === this) autoplay.pauseControl.set(null);
        if (this.isPointerOn) autoplay.isPointerOnPauseControl.set(false);
        if (this.isFocusOn) autoplay.isFocusOnPauseControl.set(false);
      });
    });

    assertInsideCarousel(!!this.carousel || !!this.outsideHold, 'CarouselPlayToggleDirective');
  }

  protected toggle() {
    if (this.isDisabled()) return;

    this.autoplay()?.toggle();
  }

  protected setPointerOn(event: PointerEvent, isOn: boolean) {
    if (event.pointerType === 'touch') return;

    this.isPointerOn = isOn;
    this.autoplay()?.isPointerOnPauseControl.set(isOn);
  }

  protected setFocusOn(isOn: boolean) {
    this.isFocusOn = isOn;
    this.autoplay()?.isFocusOnPauseControl.set(isOn);
  }
}
