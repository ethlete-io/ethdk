import { afterRenderEffect, computed, Directive, ElementRef, inject } from '@angular/core';
import { injectObserveMediaQuery, signalHostElementIntersection } from '@ethlete/core';

/** Runs a silent looping video only while it is in view and the person has not asked for reduced motion. */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- only studio-media uses it
  selector: 'video[studioVideo]',
  host: { '[muted]': 'true', '[loop]': 'true', playsinline: '', preload: 'metadata' },
})
export class DesignVideoDirective {
  private host = inject<ElementRef<HTMLVideoElement>>(ElementRef);
  private isCalm = injectObserveMediaQuery('(prefers-reduced-motion: reduce)');
  private intersection = signalHostElementIntersection();
  private runs = computed(() => !this.isCalm() && !!this.intersection().at(-1)?.isIntersecting);

  public constructor() {
    afterRenderEffect(() => {
      const video = this.host.nativeElement;
      // eslint-disable-next-line ethlete/no-dom-query -- a part of the product does not know the frame it is drawn in
      const isInPrototype = !!video.closest('[data-screen]');
      if (isInPrototype && this.runs()) void video.play().catch(() => undefined);
      else video.pause();
    });
  }
}
