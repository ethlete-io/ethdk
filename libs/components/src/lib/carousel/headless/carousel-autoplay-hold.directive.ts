import { Directive, effect, input, signal, untracked } from '@angular/core';
import { CarouselAutoplayDirective } from './carousel-autoplay.directive';
import { CAROUSEL_AUTOPLAY_HOLD_TOKEN } from './carousel.tokens';

/**
 * Extends a carousel's hover and focus pauses to an element outside it, such as your own arrows and dots next to
 * `<et-carousel>`. `pauseOnHover` and `pauseOnFocus` on the carousel still decide. An `etCarouselPlayToggle` inside
 * the element controls the same autoplay.
 *
 * @example
 * <et-carousel #autoplay="etCarouselAutoplay" [showControls]="false" autoplay>…</et-carousel>
 * <div [etCarouselAutoplayHold]="autoplay">…</div>
 */
@Directive({
  selector: '[etCarouselAutoplayHold]',
  exportAs: 'etCarouselAutoplayHold',
  providers: [{ provide: CAROUSEL_AUTOPLAY_HOLD_TOKEN, useExisting: CarouselAutoplayHoldDirective }],
  host: {
    '(pointerenter)': 'setHovered($event, true)',
    '(pointerleave)': 'setHovered($event, false)',
    '(focusin)': 'isFocusWithin.set(true)',
    '(focusout)': 'isFocusWithin.set(false)',
  },
})
export class CarouselAutoplayHoldDirective {
  /** The autoplay to hold, from `#autoplay="etCarouselAutoplay"` on the carousel. `null` holds nothing. */
  public autoplay = input.required<CarouselAutoplayDirective | null>({ alias: 'etCarouselAutoplayHold' });

  /** @internal */
  public isHovered = signal(false);

  /** @internal */
  public isFocusWithin = signal(false);

  constructor() {
    effect((onCleanup) => {
      const autoplay = this.autoplay();

      if (!autoplay) return;

      untracked(() => autoplay.outsideHolds.update((holds) => [...holds, this]));

      onCleanup(() => autoplay.outsideHolds.update((holds) => holds.filter((hold) => hold !== this)));
    });
  }

  protected setHovered(event: PointerEvent, isHovered: boolean) {
    if (event.pointerType === 'touch') return;

    this.isHovered.set(isHovered);
  }
}
